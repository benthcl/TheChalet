// Light snow over the photo on Home, from November to April. Runs only while it is on screen.
export function initSnow() {
    const canvas = document.getElementById('snow');
    const month = new Date().getMonth();
    const winter = month >= 10 || month <= 3;
    if (!canvas || !winter || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    let width = 0, height = 0, flakes = [], running = false, last = 0;

    new ResizeObserver(() => {
        const ratio = Math.min(devicePixelRatio || 1, 2);
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        canvas.width = width * ratio;
        canvas.height = height * ratio;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        flakes = Array.from({ length: Math.min(90, Math.round(width / 7)) }, () => ({
            x: Math.random() * width,
            y: Math.random() * height,
            r: 0.8 + Math.random() * 2,
            phase: Math.random() * 6
        }));
    }).observe(canvas);

    function tick(now) {
        if (!running) return;
        const seconds = Math.min(50, now - last) / 1000;
        last = now;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#fff';
        for (const f of flakes) {
            f.y += (14 + f.r * 15) * seconds;
            f.x += Math.sin(now / 1700 + f.phase) * 9 * seconds;
            if (f.y > height + 4) {
                f.y = -4;
                f.x = Math.random() * width;
            }
            ctx.globalAlpha = 0.35 + f.r * 0.2;
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, 7);
            ctx.fill();
        }
        requestAnimationFrame(tick);
    }

    new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting === running) return;
        running = entry.isIntersecting;
        if (running) {
            last = performance.now();
            requestAnimationFrame(tick);
        }
    }).observe(canvas);
}
