// FLIP Desklet: one split-flap card built from St/Clutter actors.
//
// Layers, back to front (the same stack as FlipLeaf in the desktop app):
//
//   base          slit colour + drop shadow, rounded
//   staticTop     upper half of the NEW value
//   staticBottom  lower half of the OLD value until the flap has landed
//   shadeTop      shadow the falling flap leaves on the new upper half
//   shadeBottom   shadow the falling flap casts on the old lower half
//   flapBottom    lower half of the NEW value, swings 90° → 0° and bounces
//   flapTop       upper half of the OLD value, folds 0° → 90°
//   hinges        the two small notches at the slit
//
// Each flap folds about its own hinge by scaling (Core.flapTransform): its
// height follows the perspective projection of the fold and it widens as it
// comes towards the viewer, with the same distance as the CSS `perspective`
// of the desktop app. Scaling is plain 2D, so it renders the same on every
// Cinnamon release and stays cheap for the compositor.
//
// Nothing animates unless the value changes. A change that arrives during a
// flip finishes the running flip instantly and starts the new one from the
// value that was showing, so no card can ever show a wrong digit.

const Clutter = imports.gi.Clutter;
const St = imports.gi.St;

function _newTimeline(duration, actor) {
    try {
        // Newer Clutter ties timelines to an actor's frame clock.
        return new Clutter.Timeline({ duration: duration, actor: actor });
    } catch (e) {
        return new Clutter.Timeline({ duration: duration });
    }
}

var FlipCard = class FlipCard {
    constructor(core, value) {
        this._core = core;
        this._value = value === undefined ? ' ' : value;
        this._from = this._value;
        this._timeline = null;
        this._metrics = null;
        this._g = null;

        this.actor = new St.Widget({ style_class: 'flip-card', reactive: false });
        this._base = new St.Widget({ style_class: 'flip-card-base' });
        this._staticTop = this._half('top', false);
        this._staticBottom = this._half('bottom', false);
        this._shadeTop = new St.Widget({ style_class: 'flip-shade', opacity: 0 });
        this._shadeBottom = new St.Widget({ style_class: 'flip-shade', opacity: 0 });
        this._flapBottom = this._half('bottom', true);
        this._flapTop = this._half('top', true);
        this._hingeL = new St.Widget({ style_class: 'flip-hinge' });
        this._hingeR = new St.Widget({ style_class: 'flip-hinge' });
        // Reference glyph used to centre digits by their ink, not line box.
        this._ref = new St.Label({ text: '0', opacity: 0 });

        for (const a of [this._ref, this._base, this._staticTop.box, this._staticBottom.box,
            this._shadeTop, this._shadeBottom, this._flapBottom.box, this._flapTop.box,
            this._hingeL, this._hingeR])
            this.actor.add_child(a);

        this._flapTop.box.hide();
        this._flapBottom.box.hide();

        this._mappedId = this.actor.connect('notify::mapped', () => {
            if (this.actor.mapped)
                this._relayoutText();
        });
        // A new font or size: measure again. ensure_style() in _measure()
        // emits this signal itself, so ignore it while measuring.
        this._measuring = false;
        this._styleId = this._ref.connect('style-changed', () => {
            if (this._measuring)
                return;
            this._metrics = null;
            this._relayoutText();
        });
    }

    _half(side, flap) {
        const box = new St.Widget({ clip_to_allocation: true });
        const label = new St.Label({ text: ' ' });
        box.add_child(label);
        let shade = null;
        if (flap) {
            shade = new St.Widget({ opacity: 0 });
            box.add_child(shade);
        }
        return { box: box, label: label, shade: shade, side: side };
    }

    get value() {
        return this._value;
    }

    get animating() {
        return !!this._timeline;
    }

    /**
     * g: {
     *   height, widthRatio, fontRatio  (logical px / ratios of the height)
     *   scale                          (Cinnamon UI scale)
     *   font, weight, tokens           (CSS family, weight, theme tokens)
     * }
     */
    configure(g) {
        this._finish();
        this._g = g;
        this._metrics = null;
        const S = g.scale || 1;
        const H = Math.max(8, Math.round(g.height * S));
        const W = Math.round(H * g.widthRatio);
        const slit = Math.max(1, Math.round(H * 0.011));
        const topH = Math.floor((H - slit) / 2);
        const bottomY = topH + slit;
        const bottomH = H - bottomY;
        const r = (H * 0.075) / S;
        const t = g.tokens;
        const C = this._core;
        this._geo = { H: H, W: W, slit: slit, topH: topH, bottomY: bottomY, bottomH: bottomH };

        this.actor.set_size(W, H);
        this._base.set_position(0, 0);
        this._base.set_size(W, H);
        this._base.set_style(
            `background-color: ${t.cardSlit}; border-radius: ${r}px;` +
            `box-shadow: 0 ${(H * 0.04) / S}px ${(H * 0.1) / S}px 0 ${t.cardShadow};`);

        const topStyle =
            `border-radius: ${r}px ${r}px 0 0;` +
            'background-gradient-direction: vertical;' +
            `background-gradient-start: ${C.mix(t.cardTop, t.scheme === 'light' ? '#ffffff' : '#ffffff', 0.035)};` +
            `background-gradient-end: ${C.mix(t.cardTop, '#000000', 0.04)};`;
        const bottomStyle =
            `border-radius: 0 0 ${r}px ${r}px;` +
            'background-gradient-direction: vertical;' +
            `background-gradient-start: ${C.mix(t.cardBottom, '#000000', 0.1)};` +
            `background-gradient-end: ${t.cardBottom};`;

        for (const half of [this._staticTop, this._flapTop]) {
            half.box.set_position(0, 0);
            half.box.set_size(W, topH);
            half.box.set_style(topStyle);
        }
        for (const half of [this._staticBottom, this._flapBottom]) {
            half.box.set_position(0, bottomY);
            half.box.set_size(W, bottomH);
            half.box.set_style(bottomStyle);
        }
        this._flapTop.shade.set_size(W, topH);
        this._flapTop.shade.set_style(
            `border-radius: ${r}px ${r}px 0 0; background-gradient-direction: vertical;` +
            'background-gradient-start: rgba(0,0,0,0.35); background-gradient-end: rgba(0,0,0,1);');
        this._flapBottom.shade.set_size(W, bottomH);
        this._flapBottom.shade.set_style(
            `border-radius: 0 0 ${r}px ${r}px; background-gradient-direction: vertical;` +
            'background-gradient-start: rgba(0,0,0,1); background-gradient-end: rgba(0,0,0,0.3);');

        this._shadeTop.set_position(0, 0);
        this._shadeTop.set_size(W, topH);
        this._shadeTop.set_style(
            `border-radius: ${r}px ${r}px 0 0; background-gradient-direction: vertical;` +
            'background-gradient-start: rgba(0,0,0,0.15); background-gradient-end: rgba(0,0,0,1);');
        this._shadeBottom.set_position(0, bottomY);
        this._shadeBottom.set_size(W, bottomH);
        this._shadeBottom.set_style(
            `border-radius: 0 0 ${r}px ${r}px; background-gradient-direction: vertical;` +
            'background-gradient-start: rgba(0,0,0,1); background-gradient-end: rgba(0,0,0,0.2);');

        const nw = Math.max(1, Math.round(H * 0.022));
        const nh = Math.max(2, Math.round(H * 0.1));
        const ny = Math.round(H / 2 - nh / 2);
        const hingeStyle = `background-color: ${t.cardSlit}; border-radius: ${(H * 0.01) / S}px;`;
        this._hingeL.set_position(-Math.round(H * 0.006), ny);
        this._hingeR.set_position(W - nw + Math.round(H * 0.006), ny);
        for (const n of [this._hingeL, this._hingeR]) {
            n.set_size(nw, nh);
            n.set_style(hingeStyle);
            n.opacity = 217;
        }

        const fontPx = (H * g.fontRatio) / S;
        const glow = t.digitGlow && t.digitGlow !== 'transparent'
            ? `text-shadow: 0 0 ${(H * 0.09) / S}px ${t.digitGlow};` : '';
        const glyphStyle =
            `font-family: ${g.font}; font-weight: ${g.weight}; font-size: ${fontPx}px;` +
            `color: ${t.cardDigit}; ${glow}`;
        this._ref.set_style(glyphStyle);
        for (const half of this._halves())
            half.label.set_style(glyphStyle);

        this._resetLayers();
        this._relayoutText();
    }

    _halves() {
        return [this._staticTop, this._staticBottom, this._flapTop, this._flapBottom];
    }

    // Vertical position that puts the ink centre of a digit on the hinge.
    _measure() {
        if (this._metrics || !this._geo || !this.actor.get_stage())
            return this._metrics;
        try {
            this._measuring = true;
            try {
                this._ref.ensure_style();
            } finally {
                this._measuring = false;
            }
            const layout = this._ref.clutter_text.get_layout();
            const [ink, logical] = layout.get_pixel_extents();
            const centre = ink.height > 0 ? ink.y + ink.height / 2 : logical.y + logical.height / 2;
            this._metrics = { y: Math.round(this._geo.H / 2 - centre) };
        } catch (e) {
            const [, natH] = this._ref.get_preferred_height(-1);
            this._metrics = { y: Math.round((this._geo.H - natH) / 2) };
        }
        return this._metrics;
    }

    _placeLabel(half) {
        const m = this._measure();
        if (!m)
            return;
        // Resolve the font first; an unstyled label measures too narrow.
        half.label.ensure_style();
        const [, natW] = half.label.get_preferred_width(-1);
        const x = Math.round((this._geo.W - natW) / 2);
        const y = half.side === 'top' ? m.y : m.y - this._geo.bottomY;
        half.label.set_position(x, y);
    }

    _setText(half, text) {
        if (half.label.text !== text)
            half.label.set_text(text);
        this._placeLabel(half);
    }

    _relayoutText() {
        if (!this._geo)
            return;
        for (const half of this._halves())
            this._placeLabel(half);
    }

    _resetLayers() {
        this._setText(this._staticTop, this._value);
        this._setText(this._staticBottom, this._value);
        this._flapTop.box.hide();
        this._flapBottom.box.hide();
        this._setFlap(this._flapTop, 0);
        this._setFlap(this._flapBottom, 0);
        this._shadeTop.opacity = 0;
        this._shadeBottom.opacity = 0;
    }

    _setFlap(half, angle) {
        const g = this._geo;
        if (!g)
            return;
        const box = half.box;
        const t = this._core.flapTransform(Math.abs(angle), half.side === 'top' ? g.topH : g.bottomH, g.H * 4.2);
        // Pivot on the hinge: the bottom edge of a top half, the top edge of
        // a bottom half. A small negative angle (the bounce) folds slightly
        // the other way, which reads the same at a few degrees.
        box.set_pivot_point(0.5, half.side === 'top' ? 1 : 0);
        box.scale_x = t.scaleX;
        box.scale_y = Math.max(0.0001, t.scaleY);
    }

    /**
     * Show `value`. Flips only when the text changes and `anim` is given:
     * anim = { duration, intensity } or null for an instant change.
     */
    setValue(value, anim) {
        if (value === this._value)
            return false;
        this._finish();
        const from = this._value;
        this._value = value;
        if (!anim || !this._geo || !this.actor.mapped) {
            this._resetLayers();
            return true;
        }

        this._from = from;
        this._anim = anim;
        this._setText(this._staticTop, value);
        this._setText(this._staticBottom, from);
        this._setText(this._flapTop, from);
        this._setText(this._flapBottom, value);
        this._applyFrame(0);
        this._flapTop.box.show();

        const total = Math.ceil(this._core.flipTotal(anim.duration));
        this._timeline = _newTimeline(total, this.actor);
        this._frameId = this._timeline.connect('new-frame', () => {
            this._applyFrame(this._timeline.get_elapsed_time());
        });
        this._doneId = this._timeline.connect('completed', () => this._finish());
        this._timeline.start();
        return true;
    }

    _applyFrame(ms) {
        const f = this._core.flipFrame(ms, this._anim.duration, this._anim.intensity);
        this._flapTop.box.visible = f.topVisible;
        if (f.topVisible) {
            this._setFlap(this._flapTop, f.topAngle);
            this._flapTop.shade.opacity = Math.round(255 * f.topShade);
        }
        this._flapBottom.box.visible = f.bottomVisible;
        if (f.bottomVisible) {
            this._setFlap(this._flapBottom, f.bottomAngle);
            this._flapBottom.shade.opacity = Math.round(255 * f.bottomShade);
        }
        this._shadeTop.opacity = Math.round(255 * f.revealShade);
        this._shadeBottom.opacity = Math.round(255 * f.castShade);
    }

    // Jump to the settled state of the current value.
    _finish() {
        if (this._timeline) {
            const tl = this._timeline;
            this._timeline = null;
            tl.disconnect(this._frameId);
            tl.disconnect(this._doneId);
            tl.stop();
            this._resetLayers();
        }
    }

    destroy() {
        this._finish();
        if (this._mappedId)
            this.actor.disconnect(this._mappedId);
        if (this._styleId)
            this._ref.disconnect(this._styleId);
        this._mappedId = 0;
        this._styleId = 0;
        this.actor.destroy();
    }
};
