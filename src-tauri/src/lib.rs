//! Native side of FLIP.
//!
//! The UI (React, in the webview) owns all timer logic. Rust provides what a
//! webview cannot do reliably on its own:
//!
//! * a wall-clock **alert scheduler**, so completion notifications fire on
//!   time even when the webview is throttled in the background or the
//!   machine was suspended;
//! * the **system tray** menu and close-to-tray behaviour;
//! * single-instance handling, notifications and launch-at-login plugins.

use std::collections::HashMap;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_notification::NotificationExt;

/// Shared native state.
#[derive(Default)]
pub struct AppState {
    alerts: Alerts,
    close_to_tray: AtomicBool,
    tray_ok: AtomicBool,
}

impl AppState {
    /// Closing hides to the tray only when enabled *and* a tray exists,
    /// so the window can never become unreachable.
    fn hides_on_close(&self) -> bool {
        self.close_to_tray.load(Ordering::SeqCst) && self.tray_ok.load(Ordering::SeqCst)
    }
}

/// Generation-counted alert registry: rescheduling or cancelling an alert
/// bumps its generation, which silently retires any older waiting thread.
#[derive(Default)]
pub struct Alerts {
    current: Mutex<HashMap<String, u64>>,
    counter: AtomicU64,
}

impl Alerts {
    pub fn schedule(&self, id: &str) -> u64 {
        let generation = self.counter.fetch_add(1, Ordering::SeqCst) + 1;
        self.lock().insert(id.to_owned(), generation);
        generation
    }

    pub fn cancel(&self, id: &str) {
        self.lock().remove(id);
    }

    pub fn is_current(&self, id: &str, generation: u64) -> bool {
        self.lock().get(id) == Some(&generation)
    }

    /// Atomically retire the alert if it is still the current generation.
    pub fn take(&self, id: &str, generation: u64) -> bool {
        let mut map = self.lock();
        if map.get(id) == Some(&generation) {
            map.remove(id);
            true
        } else {
            false
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, u64>> {
        self.current.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// How long to sleep before re-checking the wall clock.
/// Short polls (≤ 500 ms) keep alerts accurate across system suspend, where
/// a single long monotonic sleep would fire late by the time spent asleep.
pub fn poll_delay(now: u64, at: u64) -> Option<Duration> {
    if now >= at {
        None
    } else {
        Some(Duration::from_millis((at - now).min(500)))
    }
}

#[tauri::command]
fn schedule_alert(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    at_ms: u64,
    title: String,
    body: String,
    notify: bool,
) {
    let generation = state.alerts.schedule(&id);
    std::thread::spawn(move || {
        while let Some(delay) = poll_delay(now_ms(), at_ms) {
            std::thread::sleep(delay);
            let st = app.state::<AppState>();
            if !st.alerts.is_current(&id, generation) {
                return;
            }
        }
        if !app.state::<AppState>().alerts.take(&id, generation) {
            return;
        }
        if notify {
            let builder = app.notification().builder();
            if let Err(e) = builder.title(&title).body(&body).show() {
                eprintln!("FLIP: notification failed: {e}");
            }
        }
        // Wake the UI so it processes the completion (sound, history) immediately.
        let _ = app.emit("flip://alert", id);
    });
}

#[tauri::command]
fn cancel_alert(state: State<'_, AppState>, id: String) {
    state.alerts.cancel(&id);
}

#[tauri::command]
fn set_close_to_tray(state: State<'_, AppState>, enabled: bool) {
    state.close_to_tray.store(enabled, Ordering::SeqCst);
}

#[tauri::command]
fn tray_available(state: State<'_, AppState>) -> bool {
    state.tray_ok.load(Ordering::SeqCst)
}

#[tauri::command]
fn set_tray_status(app: AppHandle, text: String) {
    if let Some(tray) = app.tray_by_id("main") {
        // Tooltips are not supported by every Linux tray host; ignore errors.
        let _ = tray.set_tooltip(Some(&text));
    }
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show FLIP", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Start / pause timer", true, None::<&str>)?;
    let focus = MenuItem::with_id(app, "focus", "Focus mode", true, None::<&str>)?;
    let mini = MenuItem::with_id(app, "mini", "Mini clock", true, None::<&str>)?;
    let pin = MenuItem::with_id(app, "pin", "Always on top", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit FLIP", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&show, &toggle, &focus, &mini, &pin, &separator, &quit],
    )?;

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("FLIP")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main(app),
            "quit" => app.exit(0),
            action @ ("focus" | "mini") => {
                show_main(app);
                let _ = app.emit("flip://tray", action);
            }
            action => {
                let _ = app.emit("flip://tray", action);
            }
        })
        .on_tray_icon_event(|tray, event| {
            // Linux tray hosts do not report clicks; the menu covers that case.
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// NVIDIA's proprietary driver and WebKitGTK's DMA-BUF renderer can produce a
/// blank window on some Linux setups. Opt out only when that driver is
/// present and the user has not chosen a value themselves.
#[cfg(target_os = "linux")]
fn linux_webkit_workarounds() {
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none()
        && std::path::Path::new("/proc/driver/nvidia").exists()
    {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    linux_webkit_workarounds();

    let mut builder = tauri::Builder::default();

    // Must be registered first: a second launch focuses the running clock.
    #[cfg(desktop)]
    {
        let single = tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app));
        builder = builder.plugin(single);
    }

    builder
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .manage(AppState::default())
        .setup(|app| {
            // A missing tray host (or appindicator library on Linux) must never
            // stop the clock from starting.
            let ok = match catch_unwind(AssertUnwindSafe(|| build_tray(app))) {
                Ok(Ok(())) => true,
                Ok(Err(e)) => {
                    eprintln!("FLIP: system tray unavailable: {e}");
                    false
                }
                Err(_) => {
                    eprintln!("FLIP: system tray unavailable (tray host library missing)");
                    false
                }
            };
            app.state::<AppState>().tray_ok.store(ok, Ordering::SeqCst);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.state::<AppState>().hides_on_close() {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            schedule_alert,
            cancel_alert,
            set_close_to_tray,
            tray_available,
            set_tray_status
        ])
        .run(tauri::generate_context!())
        .expect("error while running FLIP");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rescheduling_retires_the_previous_alert() {
        let alerts = Alerts::default();
        let first = alerts.schedule("timer");
        let second = alerts.schedule("timer");
        assert!(!alerts.is_current("timer", first));
        assert!(alerts.is_current("timer", second));
        assert!(!alerts.take("timer", first));
        assert!(alerts.take("timer", second));
        assert!(!alerts.is_current("timer", second));
    }

    #[test]
    fn cancelling_stops_an_alert() {
        let alerts = Alerts::default();
        let g = alerts.schedule("pomodoro");
        alerts.cancel("pomodoro");
        assert!(!alerts.take("pomodoro", g));
    }

    #[test]
    fn alerts_are_independent_per_id() {
        let alerts = Alerts::default();
        let t = alerts.schedule("timer");
        let p = alerts.schedule("pomodoro");
        alerts.cancel("timer");
        assert!(alerts.is_current("pomodoro", p));
        assert!(!alerts.is_current("timer", t));
    }

    #[test]
    fn polls_in_short_steps_until_due() {
        assert_eq!(poll_delay(1_000, 1_000), None);
        assert_eq!(poll_delay(2_000, 1_000), None);
        assert_eq!(poll_delay(1_000, 1_200), Some(Duration::from_millis(200)));
        assert_eq!(poll_delay(0, 60_000), Some(Duration::from_millis(500)));
    }
}
