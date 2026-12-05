// FLIP Desklet: a split-flap clock, countdown and Pomodoro timer that lives
// on the Cinnamon desktop. Part of FLIP (https://github.com/AMOS-GUY/FLipCLock);
// works on its own, without the FLIP desktop app.
//
// Design rules:
//  * Time is always computed from timestamps (lib/core.js). The desklet wakes
//    only when a visible digit changes: once a second with seconds shown,
//    otherwise every few seconds at most (to stay right after a suspend).
//  * Only cards whose character changes animate (lib/flipcard.js).
//  * Every timeout, signal and settings binding is released in
//    on_desklet_removed, so removing the desklet or restarting Cinnamon
//    leaves nothing behind. Running timers are persisted and resume.

const Desklet = imports.ui.desklet;
const Settings = imports.ui.settings;
const PopupMenu = imports.ui.popupMenu;
const Main = imports.ui.main;
const Util = imports.misc.util;
const St = imports.gi.St;
const Clutter = imports.gi.Clutter;
const GLib = imports.gi.GLib;
const Gio = imports.gi.Gio;
const Gettext = imports.gettext;

const UUID = 'flip-clock@amosguy';

Gettext.bindtextdomain(UUID, GLib.get_home_dir() + '/.local/share/locale');

function _(str) {
    const t = Gettext.dgettext(UUID, str);
    return t !== str ? t : Gettext.gettext(str);
}

// Local modules: Cinnamon 6.6+ provides getCurrentExtension(); earlier
// releases (5.4 – 6.4) provide require().
function loadLib(name) {
    try {
        const Extension = imports.ui.extension;
        if (typeof Extension.getCurrentExtension === 'function') {
            const me = Extension.getCurrentExtension();
            if (me && me.imports)
                return me.imports.lib[name];
        }
    } catch (e) {
        // fall back to require()
    }
    return require('./lib/' + name);
}

const Core = loadLib('core');
const Themes = loadLib('themes');
const Flip = loadLib('flipcard');

const FONTS = {
    sans: { family: "Inter, 'Ubuntu', 'Noto Sans', 'DejaVu Sans', sans-serif", weight: 600 },
    condensed: { family: "Oswald, 'Ubuntu Condensed', 'Noto Sans Condensed', 'DejaVu Sans Condensed', sans-serif", weight: 500 },
    mono: { family: "'JetBrains Mono', 'Ubuntu Mono', 'DejaVu Sans Mono', monospace", weight: 600 },
    serif: { family: "Fraunces, 'Noto Serif', 'DejaVu Serif', serif", weight: 600 },
};

const SIZES = { small: 56, medium: 84, large: 120, xlarge: 168 };
const SIZE_NAMES = { small: 'Small', medium: 'Medium', large: 'Large', xlarge: 'Extra large' };
const PRESETS = [1, 5, 10, 15, 25, 30, 45, 60, 90];
const MODES = ['clock', 'timer', 'pomodoro'];
const MODE_NAMES = { clock: 'Clock', timer: 'Countdown', pomodoro: 'Pomodoro' };
const PHASE_NAMES = { focus: 'Focus', short: 'Short break', long: 'Long break' };
const APP_IDS = ['FLIP.desktop', 'flip.desktop', 'app.flipclock.desktop.desktop'];

// Settings keys (settings-schema.json) and whether a change needs the cards
// rebuilt (geometry/style) or only a redraw.
const LAYOUT_KEYS = ['size', 'custom-height', 'digit-size', 'font', 'theme', 'use-accent', 'accent',
    'show-background', 'background-opacity', 'show-controls'];
const DISPLAY_KEYS = ['mode', 'time-format', 'show-seconds', 'show-period', 'leading-zero', 'show-date',
    'show-weekday', 'motion', 'flip-speed', 'intensity'];
const TIMER_KEYS = ['countdown-minutes', 'focus-minutes', 'short-minutes', 'long-minutes', 'long-every',
    'auto-start-breaks', 'auto-start-focus'];
const OTHER_KEYS = ['notify', 'sound', 'app-command'];

function lookupSettings(schema, key) {
    try {
        const source = Gio.SettingsSchemaSource.get_default();
        const found = source && source.lookup(schema, true);
        if (found && found.has_key(key))
            return new Gio.Settings({ schema_id: schema });
    } catch (e) {
        // not available on this system
    }
    return null;
}

class FlipClockDesklet extends Desklet.Desklet {
    _init(metadata, deskletId) {
        super._init(metadata, deskletId);
        this.metadata = metadata;
        this._tickId = 0;
        this._signals = [];
        this._cards = [];
        this._signature = '';
        this._removed = false;

        this.settings = new Settings.DeskletSettings(this, metadata.uuid, deskletId);
        // Settings.setValue() does not run binding callbacks, so _set() calls
        // the same handler itself.
        this._handlers = {};
        const bindAll = (keys, cb) => {
            for (const key of keys) {
                this.settings.bind(key, this._prop(key), cb);
                this._handlers[key] = cb;
            }
        };
        bindAll(LAYOUT_KEYS, () => this._rebuild());
        bindAll(DISPLAY_KEYS, () => this._refresh(true));
        bindAll(TIMER_KEYS, () => this._onTimerSettings());
        bindAll(OTHER_KEYS, null);
        this.settings.bind('state', '_savedState', null);

        // Follow the system 12/24-hour and animation preferences.
        this._iface = lookupSettings('org.cinnamon.desktop.interface', 'clock-use-24h');
        if (this._iface)
            this._connect(this._iface, 'changed::clock-use-24h', () => this._refresh(true));
        this._motionSettings = lookupSettings('org.cinnamon.desktop.interface', 'enable-animations');
        if (this._motionSettings)
            this._connect(this._motionSettings, 'changed::enable-animations', () => this._refresh(false));

        this._restoreState();
        this._buildUi();
        this._buildMenu();
        this.setHeader(_('FLIP'));
        this._rebuild();
    }

    _prop(key) {
        return '_s_' + key.replace(/-/g, '_');
    }

    _get(key) {
        return this[this._prop(key)];
    }

    _set(key, value) {
        if (this._get(key) === value)
            return;
        this.settings.setValue(key, value);
        if (this._handlers[key])
            this._handlers[key]();
    }

    _connect(obj, signal, cb) {
        const id = obj.connect(signal, cb);
        this._signals.push([obj, id]);
        return id;
    }

    /* ------------------------------ state ------------------------------ */

    _pomodoroConfig() {
        return Core.pomodoroConfig({
            focusMin: this._get('focus-minutes'),
            shortMin: this._get('short-minutes'),
            longMin: this._get('long-minutes'),
            longEvery: this._get('long-every'),
            autoStartBreaks: this._get('auto-start-breaks'),
            autoStartFocus: this._get('auto-start-focus'),
        });
    }

    _restoreState() {
        const saved = this._savedState && typeof this._savedState === 'object' ? this._savedState : {};
        this._timer = Core.countdownRestore(saved.timer, this._get('countdown-minutes') * Core.MINUTE);
        this._pomo = Core.pomodoroRestore(saved.pomodoro, this._pomodoroConfig());
        // Catch up with anything that ended while Cinnamon was not running.
        this._advance(Date.now(), true);
    }

    _saveState() {
        if (this._removed)
            return;
        this.settings.setValue('state', { timer: this._timer, pomodoro: this._pomo });
    }

    _onTimerSettings() {
        const minutes = this._get('countdown-minutes');
        if (this._timer.status === 'idle' && this._timer.durationMs !== minutes * Core.MINUTE)
            this._timer = Core.countdownCreate(minutes * Core.MINUTE);
        this._pomo = Core.pomodoroApplyConfig(this._pomo, this._pomodoroConfig());
        this._saveState();
        this._refresh(true);
    }

    // Process timer and Pomodoro completions up to `now`.
    // `quiet` skips notifications (used when restoring after a restart).
    _advance(now, quiet) {
        let changed = false;
        const t = Core.countdownTick(this._timer, now);
        if (t.finished) {
            this._timer = t.state;
            changed = true;
            if (!quiet)
                this._alert(_('Time\'s up'), _('Your FLIP countdown has finished.'));
        }
        const p = Core.pomodoroTick(this._pomo, this._pomodoroConfig(), now);
        if (p.ended.length) {
            this._pomo = p.state;
            changed = true;
            if (!quiet) {
                const last = p.ended[p.ended.length - 1];
                const next = _(PHASE_NAMES[this._pomo.phase]);
                if (last === 'focus')
                    this._alert(_('Focus session complete'), _('Next: %s').format(next));
                else
                    this._alert(_('Break is over'), _('Next: %s').format(next));
            }
        }
        if (changed)
            this._saveState();
        return changed;
    }

    _alert(title, body) {
        if (this._get('notify')) {
            try {
                Main.notify(title, body);
            } catch (e) {
                global.logError(`${UUID}: notification failed: ${e}`);
            }
        }
        if (this._get('sound')) {
            const files = ['/usr/share/sounds/freedesktop/stereo/complete.oga',
                '/usr/share/sounds/freedesktop/stereo/bell.oga'];
            const file = files.find((f) => GLib.file_test(f, GLib.FileTest.EXISTS));
            try {
                if (file && Main.soundManager && Main.soundManager.playSoundFile)
                    Main.soundManager.playSoundFile(0, file);
                else if (GLib.find_program_in_path('canberra-gtk-play'))
                    Util.spawn(['canberra-gtk-play', '-i', 'complete']);
            } catch (e) {
                global.logError(`${UUID}: sound failed: ${e}`);
            }
        }
    }

    /* ----------------------------- actions ----------------------------- */

    _mode() {
        const m = this._get('mode');
        return MODES.indexOf(m) >= 0 ? m : 'clock';
    }

    setMode(mode) {
        if (MODES.indexOf(mode) >= 0 && mode !== this._get('mode'))
            this._set('mode', mode);
    }

    toggleRun() {
        const now = Date.now();
        const mode = this._mode();
        if (mode === 'pomodoro')
            this._pomo = Core.pomodoroToggle(this._pomo, now);
        else
            this._timer = Core.countdownToggle(this._timer, now);
        if (mode === 'clock')
            this.setMode('timer');
        this._saveState();
        this._refresh(false);
    }

    reset() {
        if (this._mode() === 'pomodoro')
            this._pomo = Core.pomodoroReset(this._pomodoroConfig());
        else
            this._timer = Core.countdownReset(this._timer);
        this._saveState();
        this._refresh(false);
    }

    skipPhase() {
        this._pomo = Core.pomodoroSkip(this._pomo, this._pomodoroConfig(), Date.now());
        this._saveState();
        this._refresh(false);
    }

    addMinute() {
        this._timer = Core.countdownAdd(this._timer, Core.MINUTE, Date.now());
        this._saveState();
        this._refresh(false);
    }

    startPreset(minutes) {
        this._set('countdown-minutes', minutes);
        this._timer = Core.countdownStart(Core.countdownCreate(minutes * Core.MINUTE), Date.now());
        this._saveState();
        if (this._mode() !== 'timer')
            this._set('mode', 'timer');
        this._refresh(false);
    }

    openApp() {
        const custom = (this._get('app-command') || '').trim();
        try {
            if (custom) {
                Util.spawnCommandLine(custom);
                return;
            }
            for (const id of APP_IDS) {
                let info = null;
                try {
                    info = Gio.DesktopAppInfo.new(id);
                } catch (e) {
                    info = null;
                }
                if (info) {
                    info.launch([], null);
                    return;
                }
            }
            const local = GLib.get_home_dir() + '/.local/bin/flip.AppImage';
            const bin = GLib.find_program_in_path('flip') ||
                (GLib.file_test(local, GLib.FileTest.IS_EXECUTABLE) ? local : null);
            if (bin) {
                Util.spawn([bin]);
                return;
            }
            Main.notify(_('FLIP is not installed'),
                _('Install the FLIP desktop app from https://github.com/AMOS-GUY/FLipCLock/releases, or set its command in the desklet settings.'));
        } catch (e) {
            global.logError(`${UUID}: could not open FLIP: ${e}`);
        }
    }

    /* ------------------------------ layout ----------------------------- */

    _scale() {
        try {
            return St.ThemeContext.get_for_stage(global.stage).scale_factor || 1;
        } catch (e) {
            return global.ui_scale || 1;
        }
    }

    _cardHeight() {
        const size = this._get('size');
        if (size === 'custom')
            return Math.max(32, Math.min(320, this._get('custom-height') || 84));
        return SIZES[size] || SIZES.medium;
    }

    _tokens() {
        return Core.resolveTokens(Themes.THEMES, this._get('theme'),
            this._get('use-accent') ? this._get('accent') : null);
    }

    _buildUi() {
        this._root = new St.BoxLayout({ vertical: true, style_class: 'flip-desklet', reactive: true });
        this._display = new St.Widget({ style_class: 'flip-display', x_align: Clutter.ActorAlign.CENTER });
        this._infoRow = new St.BoxLayout({ style_class: 'flip-info-row', x_align: Clutter.ActorAlign.CENTER });
        this._info = new St.Label({ style_class: 'flip-info', text: '', y_align: Clutter.ActorAlign.CENTER });
        this._dots = new St.BoxLayout({ style_class: 'flip-dots', y_align: Clutter.ActorAlign.CENTER });
        this._infoRow.add_child(this._info);
        this._infoRow.add_child(this._dots);
        this._controls = new St.BoxLayout({ style_class: 'flip-controls', x_align: Clutter.ActorAlign.CENTER });

        this._chips = {};
        this._chipBox = new St.BoxLayout({ style_class: 'flip-chips' });
        for (const mode of MODES) {
            const chip = new St.Button({
                style_class: 'flip-chip',
                label: _(mode === 'pomodoro' ? 'Focus' : mode === 'timer' ? 'Timer' : 'Clock'),
                can_focus: true,
                reactive: true,
            });
            chip.accessible_name = _(MODE_NAMES[mode]);
            this._connect(chip, 'clicked', () => this.setMode(mode));
            this._connect(chip, 'notify::hover', () => this._updateControls());
            this._chips[mode] = chip;
            this._chipBox.add_child(chip);
        }
        this._actions = new St.BoxLayout({ style_class: 'flip-actions' });
        this._btnRun = this._iconButton('media-playback-start-symbolic', _('Start'), () => this.toggleRun());
        this._btnSecond = this._iconButton('list-add-symbolic', _('Add one minute'), () => {
            if (this._mode() === 'pomodoro')
                this.skipPhase();
            else
                this.addMinute();
        });
        this._btnReset = this._iconButton('view-refresh-symbolic', _('Reset'), () => this.reset());
        this._actions.add_child(this._btnRun);
        this._actions.add_child(this._btnSecond);
        this._actions.add_child(this._btnReset);
        this._controls.add_child(this._chipBox);
        this._controls.add_child(this._actions);

        this._root.add_child(this._display);
        this._root.add_child(this._infoRow);
        this._root.add_child(this._controls);
        this.setContent(this._root);

        this._connect(this.actor, 'notify::hover', () => this._updateControlsVisibility());
        this._connect(this.actor, 'scroll-event', (actor, event) => this._onScroll(event));
    }

    _styleButton(btn) {
        if (this._btnStyle)
            btn.set_style(this._btnStyle(btn.hover));
    }

    _iconButton(icon, name, cb) {
        const btn = new St.Button({ style_class: 'flip-button', can_focus: true, reactive: true });
        btn._icon = new St.Icon({ icon_name: icon, style_class: 'flip-button-icon' });
        btn.set_child(btn._icon);
        btn.accessible_name = name;
        this._connect(btn, 'clicked', cb);
        this._connect(btn, 'notify::hover', () => this._styleButton(btn));
        return btn;
    }

    // Ctrl + scroll wheel resizes the clock.
    _onScroll(event) {
        const state = event.get_state();
        if (!(state & Clutter.ModifierType.CONTROL_MASK))
            return Clutter.EVENT_PROPAGATE;
        const dir = event.get_scroll_direction();
        let step = 0;
        if (dir === Clutter.ScrollDirection.UP)
            step = 8;
        else if (dir === Clutter.ScrollDirection.DOWN)
            step = -8;
        if (!step)
            return Clutter.EVENT_PROPAGATE;
        const h = Math.max(32, Math.min(320, this._cardHeight() + step));
        this._set('custom-height', h);
        this._set('size', 'custom');
        return Clutter.EVENT_STOP;
    }

    _updateControlsVisibility() {
        const mode = this._get('show-controls');
        if (mode === 'never') {
            this._controls.hide();
            return;
        }
        this._controls.show();
        const shown = mode === 'always' || this.actor.hover || (this._menu && this._menu.isOpen);
        this._controls.opacity = shown ? 255 : 0;
        this._controls.reactive = shown;
    }

    // Rebuild everything that depends on geometry or theme, then redraw.
    _rebuild() {
        if (this._removed)
            return;
        const t = this._tokens();
        const S = this._scale();
        const H = this._cardHeight();
        this._t = t;
        this._H = H;
        const bgAlpha = this._get('show-background') ? this._get('background-opacity') / 100 : 0;
        const pad = Math.round(H * 0.22);
        const bg = bgAlpha > 0
            ? `background-color: ${Core.rgba(t.bg, bgAlpha)}; border: 1px solid ${Core.rgba(t.line, bgAlpha)};` +
              `box-shadow: 0 ${Math.round(H * 0.12)}px ${Math.round(H * 0.4)}px 0 rgba(0,0,0,${(0.35 * bgAlpha).toFixed(2)});`
            : 'background-color: transparent;';
        this._root.set_style(
            `${bg} border-radius: ${Math.round(H * 0.26)}px; padding: ${pad}px ${Math.round(pad * 1.25)}px ${Math.round(pad * 0.8)}px;` +
            `spacing: ${Math.round(H * 0.12)}px;`);

        // Without a solid panel, the date line sits on its own small pill in
        // the theme's colours, so it stays readable on light and dark
        // wallpapers alike (like the cards and buttons, which are opaque).
        const infoSize = Math.max(10, Math.round(H * 0.16));
        const pill = bgAlpha < 0.6
            ? `background-color: ${Core.rgba(t.bg, 0.72)}; border-radius: ${infoSize * 2}px;` +
              `padding: ${Math.round(infoSize * 0.3)}px ${Math.round(infoSize * 0.9)}px;`
            : '';
        this._info.set_style(`color: ${bgAlpha < 0.6 ? t.text : t.textMuted}; font-size: ${infoSize}px;`);
        this._infoRow.set_style(`spacing: ${Math.round(H * 0.12)}px; ${pill}`);
        this._dotStyle = {
            size: Math.max(5, Math.round(H * 0.075)),
            on: t.accent,
            off: Core.rgba(t.textMuted, 0.35),
        };
        const ctrl = Math.max(20, Math.round(H * 0.3));
        this._controls.set_style(`spacing: ${Math.round(H * 0.14)}px;`);
        // Inline styles win over the stylesheet, so hover states are styled
        // here too.
        this._chipStyle = (active, hover) =>
            `font-size: ${Math.max(9, Math.round(ctrl * 0.42))}px; padding: ${Math.round(ctrl * 0.14)}px ${Math.round(ctrl * 0.38)}px;` +
            `border-radius: ${ctrl}px; color: ${active ? t.accentText : hover ? t.text : t.textMuted};` +
            `background-color: ${active ? t.accent : Core.rgba(hover ? Core.mix(t.surfaceRaised, t.text, 0.12) : t.surfaceRaised, 0.92)};`;
        this._btnStyle = (hover) =>
            `padding: ${Math.round(ctrl * 0.2)}px; border-radius: ${ctrl}px; color: ${hover ? t.accent : t.text};` +
            `background-color: ${Core.rgba(hover ? Core.mix(t.surfaceRaised, t.text, 0.12) : t.surfaceRaised, 0.92)};` +
            `border: 1px solid ${hover ? Core.rgba(t.accent, 0.6) : t.line};`;
        for (const b of [this._btnRun, this._btnSecond, this._btnReset]) {
            this._styleButton(b);
            b._icon.set_icon_size(Math.round(ctrl * 0.55));
        }
        this._actions.set_style(`spacing: ${Math.round(ctrl * 0.25)}px;`);
        this._chipBox.set_style(`spacing: ${Math.round(ctrl * 0.15)}px;`);

        this._signature = '';
        this._refresh(true);
        this._updateControlsVisibility();
    }

    _destroyCards() {
        for (const c of this._cards)
            c.card.destroy();
        this._cards = [];
        this._display.destroy_all_children();
    }

    // Lay out the cards for a face like ['12', '34', '56'] plus an optional
    // AM/PM card, with separators between groups.
    _layout(groups, period) {
        this._destroyCards();
        const S = this._scale();
        const H = this._H;
        const font = FONTS[this._get('font')] || FONTS.sans;
        const fontRatio = 0.8 * (this._get('digit-size') || 100) / 100;
        const base = { scale: S, font: font.family, weight: font.weight, tokens: this._t };
        const P = (v) => Math.round(v * S);
        let x = 0;
        const dotSize = Math.max(3, P(H * 0.055));
        groups.forEach((g, gi) => {
            if (gi > 0) {
                const sepW = P(H * 0.34);
                for (const dy of [-1, 1]) {
                    const dot = new St.Widget({ style_class: 'flip-sep-dot' });
                    dot.set_size(dotSize, dotSize);
                    dot.set_position(Math.round(x + sepW / 2 - dotSize / 2),
                        Math.round(P(H) / 2 + dy * P(H * 0.1275) - dotSize / 2));
                    dot.set_style(`background-color: ${this._t.cardDigit}; border-radius: ${dotSize}px;`);
                    dot.opacity = 72;
                    this._display.add_child(dot);
                }
                x += sepW;
            }
            for (let i = 0; i < g.length; i++) {
                if (i > 0)
                    x += P(H * 0.05);
                const card = new Flip.FlipCard(Core, g[i]);
                card.configure(Object.assign({ height: H, widthRatio: 0.7, fontRatio: fontRatio }, base));
                card.actor.set_position(Math.round(x), 0);
                this._display.add_child(card.actor);
                this._cards.push({ card: card, group: gi, index: i });
                x += card.actor.width;
            }
        });
        let height = P(H);
        if (period !== null) {
            x += P(H * 0.1);
            const ph = H * 0.3;
            const card = new Flip.FlipCard(Core, period);
            card.configure(Object.assign({ height: ph, widthRatio: 1.2, fontRatio: 0.52 }, base,
                { weight: 600 }));
            card.actor.set_position(Math.round(x), P(H) - P(ph) - P(H * 0.02));
            this._display.add_child(card.actor);
            this._cards.push({ card: card, group: 'period', index: 0 });
            x += card.actor.width;
        }
        // Room for the drop shadows of the cards.
        this._display.set_size(Math.ceil(x), height + P(H * 0.08));
    }

    /* ------------------------------ drawing ---------------------------- */

    _use24h() {
        const f = this._get('time-format');
        if (f === '24')
            return true;
        if (f === '12')
            return false;
        return this._iface ? this._iface.get_boolean('clock-use-24h') : true;
    }

    _reducedMotion() {
        const m = this._get('motion');
        if (m === 'reduced')
            return true;
        if (m === 'full')
            return false;
        if (this._motionSettings && !this._motionSettings.get_boolean('enable-animations'))
            return true;
        return false;
    }

    _faces(now) {
        const mode = this._mode();
        if (mode === 'clock') {
            const dt = GLib.DateTime.new_now_local();
            const f = Core.clockFaces(dt.get_hour(), dt.get_minute(), dt.get_second(), {
                use24h: this._use24h(),
                showSeconds: this._get('show-seconds'),
                leadingZero: this._get('leading-zero'),
                showPeriod: this._get('show-period'),
            });
            return { groups: [f.hours, f.minutes].concat(f.seconds ? [f.seconds] : []), period: f.period, dt: dt };
        }
        const ms = mode === 'timer' ? Core.countdownRemaining(this._timer, now) : Core.pomodoroRemaining(this._pomo, now);
        const f = Core.durationFaces(ms);
        return { groups: (f.hours ? [f.hours] : []).concat([f.minutes, f.seconds]), period: null };
    }

    // Redraw. `structural` forces a re-layout check (mode/format changes).
    _refresh(structural) {
        if (this._removed || !this._t)
            return;
        const now = Date.now();
        this._advance(now, false);
        const faces = this._faces(now);
        const signature = faces.groups.map((g) => g.length).join(':') + '|' + (faces.period !== null) + '|' + this._mode();
        if (signature !== this._signature) {
            this._signature = signature;
            this._layout(faces.groups, faces.period);
        } else {
            const anim = this._reducedMotion() ? null : {
                duration: Core.flipDuration(this._get('flip-speed')),
                intensity: Core.FLIP_INTENSITY[this._get('intensity')] || Core.FLIP_INTENSITY.normal,
            };
            for (const c of this._cards) {
                const text = c.group === 'period' ? faces.period : faces.groups[c.group][c.index];
                c.card.setValue(text, anim);
            }
        }
        this._updateInfo(faces);
        this._updateControls();
        this._schedule(now);
    }

    _updateInfo(faces) {
        const mode = this._mode();
        let text = '';
        let dots = 0, filled = 0;
        if (mode === 'clock') {
            const parts = [];
            if (this._get('show-weekday'))
                parts.push(faces.dt.format('%A'));
            if (this._get('show-date'))
                parts.push(faces.dt.format('%-d %B %Y'));
            text = parts.join('  ·  ');
        } else if (mode === 'timer') {
            const st = this._timer.status;
            text = st === 'done' ? _('Time\'s up') : st === 'paused' ? _('Paused')
                : st === 'running' ? _('Countdown') : _('Countdown · %d min').format(Math.round(this._timer.durationMs / Core.MINUTE));
        } else {
            const cfg = this._pomodoroConfig();
            text = _(PHASE_NAMES[this._pomo.phase]) + (this._pomo.status === 'paused' ? '  ·  ' + _('Paused') : '');
            dots = cfg.longEvery;
            filled = this._pomo.phase === 'long' ? cfg.longEvery : this._pomo.done;
        }
        this._info.set_text(text.toUpperCase());
        this._info.visible = text.length > 0;
        if (this._dots.get_n_children() !== dots || this._dotsFilled !== filled || this._dotsTheme !== this._t) {
            this._dots.destroy_all_children();
            const d = this._dotStyle;
            for (let i = 0; i < dots; i++) {
                const dot = new St.Widget({ y_align: Clutter.ActorAlign.CENTER });
                dot.set_size(d.size * this._scale(), d.size * this._scale());
                dot.set_style(`background-color: ${i < filled ? d.on : d.off}; border-radius: ${d.size}px;`);
                this._dots.add_child(dot);
            }
            this._dots.set_style(`spacing: ${Math.round(d.size * 0.8)}px;`);
            this._dotsFilled = filled;
            this._dotsTheme = this._t;
        }
        this._infoRow.visible = this._info.visible || dots > 0;
    }

    _updateControls() {
        const mode = this._mode();
        for (const m of MODES)
            this._chips[m].set_style(this._chipStyle(m === mode, this._chips[m].hover));
        const running = mode === 'pomodoro' ? this._pomo.status === 'running' : this._timer.status === 'running';
        this._actions.visible = mode !== 'clock';
        this._btnRun._icon.icon_name = running ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        this._btnRun.accessible_name = running ? _('Pause') : _('Start');
        this._btnSecond._icon.icon_name = mode === 'pomodoro' ? 'media-skip-forward-symbolic' : 'list-add-symbolic';
        this._btnSecond.accessible_name = mode === 'pomodoro' ? _('Skip phase') : _('Add one minute');
    }

    // Sleep until the next visible change. GLib timeouts run on the monotonic
    // clock, which stops during suspend; the cap keeps a minutes-only clock
    // correct within a few seconds of waking up.
    _schedule(now) {
        if (this._tickId) {
            GLib.source_remove(this._tickId);
            this._tickId = 0;
        }
        if (this._removed)
            return;
        const mode = this._mode();
        let delay;
        if (mode === 'clock') {
            delay = this._get('show-seconds') ? Core.msUntilNext(now, Core.SECOND)
                : Math.min(Core.msUntilNext(now, Core.MINUTE), 5000);
        } else {
            const running = mode === 'timer' ? this._timer.status === 'running' : this._pomo.status === 'running';
            if (running) {
                const ms = mode === 'timer' ? Core.countdownRemaining(this._timer, now) : Core.pomodoroRemaining(this._pomo, now);
                delay = Core.countdownDelay(ms) || 1;
            } else {
                // Nothing moves on screen; a slow heartbeat keeps a timer
                // running in the other mode on schedule.
                const other = this._timer.status === 'running' || this._pomo.status === 'running';
                if (!other)
                    return;
                delay = 1000;
            }
        }
        // Wake a few ms after the boundary so the new second is certain.
        this._tickId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(1, Math.round(delay) + 4), () => {
            this._tickId = 0;
            this._refresh(false);
            return GLib.SOURCE_REMOVE;
        });
    }

    /* ------------------------------- menu ------------------------------ */

    _buildMenu() {
        const menu = this._menu;
        this._miRun = new PopupMenu.PopupMenuItem(_('Start'));
        this._connect(this._miRun, 'activate', () => this.toggleRun());
        this._miSkip = new PopupMenu.PopupMenuItem(_('Skip to next phase'));
        this._connect(this._miSkip, 'activate', () => this.skipPhase());
        this._miReset = new PopupMenu.PopupMenuItem(_('Reset'));
        this._connect(this._miReset, 'activate', () => this.reset());
        menu.addMenuItem(this._miRun);
        menu.addMenuItem(this._miSkip);
        menu.addMenuItem(this._miReset);

        this._modeItems = {};
        const modeMenu = new PopupMenu.PopupSubMenuMenuItem(_('Mode'));
        for (const m of MODES) {
            const item = new PopupMenu.PopupMenuItem(_(MODE_NAMES[m]));
            this._connect(item, 'activate', () => this.setMode(m));
            modeMenu.menu.addMenuItem(item);
            this._modeItems[m] = item;
        }
        menu.addMenuItem(modeMenu);

        const presetMenu = new PopupMenu.PopupSubMenuMenuItem(_('Start a countdown'));
        for (const min of PRESETS) {
            const label = min < 60 ? _('%d minutes').format(min) : min === 60 ? _('1 hour') : _('%d minutes').format(min);
            const item = new PopupMenu.PopupMenuItem(min === 1 ? _('1 minute') : label);
            this._connect(item, 'activate', () => this.startPreset(min));
            presetMenu.menu.addMenuItem(item);
        }
        menu.addMenuItem(presetMenu);

        this._miSeconds = new PopupMenu.PopupSwitchMenuItem(_('Show seconds'), !!this._get('show-seconds'));
        this._connect(this._miSeconds, 'toggled', (item, state) => this._set('show-seconds', state));
        menu.addMenuItem(this._miSeconds);

        this._themeItems = {};
        const themeMenu = new PopupMenu.PopupSubMenuMenuItem(_('Theme'));
        for (const id of Themes.THEME_ORDER) {
            const item = new PopupMenu.PopupMenuItem(_(Themes.THEME_NAMES[id]));
            this._connect(item, 'activate', () => this._set('theme', id));
            themeMenu.menu.addMenuItem(item);
            this._themeItems[id] = item;
        }
        menu.addMenuItem(themeMenu);

        this._sizeItems = {};
        const sizeMenu = new PopupMenu.PopupSubMenuMenuItem(_('Size'));
        for (const id of Object.keys(SIZES)) {
            const item = new PopupMenu.PopupMenuItem(_(SIZE_NAMES[id]));
            this._connect(item, 'activate', () => this._set('size', id));
            sizeMenu.menu.addMenuItem(item);
            this._sizeItems[id] = item;
        }
        menu.addMenuItem(sizeMenu);

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const open = new PopupMenu.PopupMenuItem(_('Open FLIP'));
        this._connect(open, 'activate', () => this.openApp());
        menu.addMenuItem(open);

        this._connect(menu, 'open-state-changed', (m, open) => {
            if (open)
                this._syncMenu();
            this._updateControlsVisibility();
        });
    }

    _syncMenu() {
        const mode = this._mode();
        const running = mode === 'pomodoro' ? this._pomo.status === 'running' : this._timer.status === 'running';
        this._miRun.label.set_text(running ? _('Pause') : _('Start'));
        this._miRun.actor.visible = mode !== 'clock';
        this._miReset.actor.visible = mode !== 'clock';
        this._miSkip.actor.visible = mode === 'pomodoro';
        this._miSeconds.setToggleState(!!this._get('show-seconds'));
        this._miSeconds.actor.visible = mode === 'clock';
        const dot = (items, active) => {
            for (const k in items)
                items[k].setOrnament(PopupMenu.OrnamentType.DOT, k === active);
        };
        dot(this._modeItems, mode);
        dot(this._themeItems, this._get('theme'));
        dot(this._sizeItems, this._get('size'));
    }

    /* ---------------------------- lifecycle ---------------------------- */

    on_desklet_clicked(event) {
        // Clicking a finished countdown acknowledges it.
        if (this._mode() === 'timer' && this._timer.status === 'done')
            this.reset();
    }

    on_desklet_removed() {
        this._removed = true;
        if (this._tickId) {
            GLib.source_remove(this._tickId);
            this._tickId = 0;
        }
        for (const [obj, id] of this._signals) {
            try {
                obj.disconnect(id);
            } catch (e) {
                // already destroyed
            }
        }
        this._signals = [];
        this._destroyCards();
        if (this.settings && this.settings.finalize)
            this.settings.finalize();
        this._iface = null;
        this._motionSettings = null;
    }
}

function main(metadata, deskletId) {
    return new FlipClockDesklet(metadata, deskletId);
}
