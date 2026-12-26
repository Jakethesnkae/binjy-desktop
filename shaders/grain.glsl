// Takes heavy film grain out of HDR films, and only that: it measures how grainy the picture is, and leaves clean films as they are.
// On test pictures a clean film measures 0.002 and a very grainy one 0.006 or more.

//!HOOK LUMA
//!BIND HOOKED
//!SAVE GRAIN
//!WIDTH 1
//!HEIGHT 1
//!COMPONENTS 1
//!DESC Binjy grain (measure)
#define ACROSS 28
#define DOWN 16
float P(vec2 at, float x, float y) { return HOOKED_tex(at + HOOKED_pt * vec2(x, y) * max(3.0, floor(HOOKED_size.y / 540.0))).x; }
vec4 hook() {
    float r[ACROSS * DOWN]; float seen = 0.0, sum = 0.0;
    for (int i = 0; i < ACROSS * DOWN; i++) {
        vec2 at = (vec2(float(i % ACROSS), float(i / ACROSS)) + 0.5) / vec2(float(ACROSS), float(DOWN));
        float mid = P(at, 0.0, 0.0), lap = P(at, -1.0, -1.0) + P(at, 1.0, -1.0) + P(at, -1.0, 1.0) + P(at, 1.0, 1.0) - 2.0 * (P(at, 0.0, -1.0) + P(at, -1.0, 0.0) + P(at, 1.0, 0.0) + P(at, 0.0, 1.0)) + 4.0 * mid;
        r[i] = mid < 0.09 ? -1.0 : abs(lap) / 6.0 * 1.2533;   // black bars and deep shadows say nothing
        if (r[i] >= 0.0) { sum += r[i]; seen += 1.0; }
    }
    float mean = seen > 0.0 ? sum / seen : 0.0;
    for (int again = 0; again < 4; again++) {   // edges and fine patterns stand out from grain, so they are left out
        sum = 0.0; seen = 0.0;
        for (int i = 0; i < ACROSS * DOWN; i++) if (r[i] >= 0.0 && r[i] <= 2.5 * mean) { sum += r[i]; seen += 1.0; }
        mean = seen > 0.0 ? sum / seen : 0.0;
    }
    return vec4(seen < 30.0 ? 0.0 : mean);
}

//!HOOK LUMA
//!BIND HOOKED
//!BIND GRAIN
//!DESC Binjy grain (picture)
vec4 hook() {
    float grain = GRAIN_tex(vec2(0.5)).x, much = smoothstep(0.0028, 0.0045, grain);
    vec4 was = HOOKED_texOff(vec2(0.0));
    if (much <= 0.0) return was;
    float mid = 0.0, sum = 0.0, all = 0.0, near = min(5.0 * grain, 0.035), k = 0.5 / (near * near);
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float w = exp(-float(x * x + y * y) / 4.0); mid += HOOKED_texOff(vec2(x, y)).x * w; all += w; }
    mid /= all; all = 0.0;
    for (int y = -5; y <= 5; y++) for (int x = -5; x <= 5; x++) {
        if (((x + y) & 1) != 0) continue;
        float v = HOOKED_texOff(vec2(x, y)).x, d = v - mid, w = exp(-float(x * x + y * y) / 18.0 - d * d * k);
        sum += v * w; all += w;
    }
    was.x = mix(was.x, sum / all, 0.85 * much);
    return was;
}

//!HOOK CHROMA
//!BIND HOOKED
//!BIND GRAIN
//!DESC Binjy grain (color)
vec4 hook() {
    float grain = GRAIN_tex(vec2(0.5)).x, much = smoothstep(0.0028, 0.0045, grain);
    vec4 was = HOOKED_texOff(vec2(0.0));
    if (much <= 0.0) return was;
    vec2 mid = vec2(0.0), sum = vec2(0.0); float all = 0.0, near = min(5.0 * grain, 0.03), k = 0.5 / (near * near);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) mid += HOOKED_texOff(vec2(x, y)).xy / 9.0;
    for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
        vec2 v = HOOKED_texOff(vec2(x, y)).xy, d = v - mid; float w = exp(-float(x * x + y * y) / 10.0 - dot(d, d) * k);
        sum += v * w; all += w;
    }
    was.xy = mix(was.xy, sum / all, much);
    return was;
}
