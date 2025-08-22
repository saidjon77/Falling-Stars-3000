import React, { useEffect, useRef, useState } from "react";
import "./App.css";

export default function App() {
  const canvasRef = useRef(null);
  const reqRef = useRef(null);

  // Game state
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => Number(localStorage.getItem("bestScore") || 0));
  const [lives, setLives] = useState(3);
  const [timeLeft, setTimeLeft] = useState(60);
  const [multiplier, setMultiplier] = useState(1);

  // Controls & power-ups
  const keys = useRef({ left: false, right: false });
  const basketX = useRef(0);
  const velX = useRef(0);
  const magnet = useRef({ active: false, t: 0 });
  const slowmo = useRef({ active: false, t: 0 });

  // Entities
  const stars = useRef([]); // {x,y,r,vy,worth}
  const bombs = useRef([]); // {x,y,r,vy}
  const powerups = useRef([]); // {x,y,r,vy,type:'magnet'|'slowmo'}

  const spawnTimer = useRef(0);
  const bombTimer = useRef(0);
  const powerTimer = useRef(0);

  // Dimensions
  const W = useRef(800);
  const H = useRef(500);
  const dpr = Math.max(1, Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio : 1));
  const basket = useRef({ w: 110, h: 18 });

  // Helpers
  const rand = (a, b) => Math.random() * (b - a) + a;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (x1, y1, x2, y2) => Math.hypot(x1 - x2, y1 - y2);

  // Init
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    const handleResize = () => {
      const parent = canvas.parentElement;
      const w = Math.min(1000, parent.clientWidth);
      const h = Math.round(w * 0.6);
      W.current = w;
      H.current = h;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    handleResize();
    window.addEventListener("resize", handleResize);

    const onKeyDown = (e) => {
      if (e.key === "ArrowLeft") keys.current.left = true;
      if (e.key === "ArrowRight") keys.current.right = true;
      if (e.key.toLowerCase() === "p") togglePause();
      if (e.key.toLowerCase() === "r") restart();
    };
    const onKeyUp = (e) => {
      if (e.key === "ArrowLeft") keys.current.left = false;
      if (e.key === "ArrowRight") keys.current.right = false;
    };
    const onMouseMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      basketX.current = clamp(x - basket.current.w / 2, 0, W.current - basket.current.w);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousemove", onMouseMove);

    // Start position
    basketX.current = (W.current - basket.current.w) / 2;

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousemove", onMouseMove);
      cancelAnimationFrame(reqRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Game loop
  useEffect(() => {
    if (!running || paused) return;

    let last = performance.now();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    const loop = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;

      update(dt);
      render(ctx);

      reqRef.current = requestAnimationFrame(loop);
    };
    reqRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(reqRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, paused]);

  // Timer countdown
  useEffect(() => {
    if (!running || paused) return;
    const id = setInterval(() => {
      setTimeLeft((t) => {
        const nt = t - 1;
        if (nt <= 0) {
          gameOver();
          return 0;
        }
        return nt;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, paused]);

  const start = () => {
    if (running) return;
    resetState();
    setRunning(true);
    setPaused(false);
  };

  const togglePause = () => {
    if (!running) return;
    setPaused((p) => !p);
  };

  const restart = () => {
    resetState();
    setRunning(true);
    setPaused(false);
  };

  const gameOver = () => {
    setRunning(false);
    setPaused(false);
    setBest((b) => {
      const nb = Math.max(b, score);
      localStorage.setItem("bestScore", String(nb));
      return nb;
    });
  };

  const resetState = () => {
    setScore(0);
    setLives(3);
    setTimeLeft(60);
    setMultiplier(1);
    stars.current = [];
    bombs.current = [];
    powerups.current = [];
    spawnTimer.current = 0;
    bombTimer.current = 0;
    powerTimer.current = 0;
    magnet.current = { active: false, t: 0 };
    slowmo.current = { active: false, t: 0 };
    basketX.current = (W.current - basket.current.w) / 2;
    velX.current = 0;
  };

  const update = (dt) => {
    // Difficulty scales with time
    const difficulty = 1 + (60 - timeLeft) * 0.02;

    // Power-up timers
    if (magnet.current.active) {
      magnet.current.t -= dt;
      if (magnet.current.t <= 0) magnet.current.active = false;
    }
    if (slowmo.current.active) {
      slowmo.current.t -= dt;
      if (slowmo.current.t <= 0) slowmo.current.active = false;
    }
    const slowFactor = slowmo.current.active ? 0.5 : 1;

    // Controls physics
    const acc = 1800;
    const maxSpeed = 700;
    if (keys.current.left) velX.current -= acc * dt;
    if (keys.current.right) velX.current += acc * dt;
    velX.current *= 0.9;
    velX.current = clamp(velX.current, -maxSpeed, maxSpeed);
    basketX.current = clamp(basketX.current + velX.current * dt, 0, W.current - basket.current.w);

    // Spawning
    spawnTimer.current -= dt;
    bombTimer.current -= dt;
    powerTimer.current -= dt;

    if (spawnTimer.current <= 0) {
      // spawn a batch of stars
      const count = Math.floor(rand(1, 3 + difficulty));
      for (let i = 0; i < count; i++) {
        stars.current.push({
          x: rand(20, W.current - 20),
          y: -rand(10, 120),
          r: rand(6, 12),
          vy: rand(150, 230) * difficulty,
          worth: Math.random() < 0.15 ? 5 : 1, // golden stars
        });
      }
      spawnTimer.current = rand(0.2, 0.55) / difficulty;
    }

    if (bombTimer.current <= 0) {
      bombs.current.push({
        x: rand(20, W.current - 20),
        y: -30,
        r: rand(12, 16),
        vy: rand(180, 260) * (0.8 + 0.3 * difficulty),
      });
      bombTimer.current = rand(0.9, 1.6) / (0.8 + 0.2 * difficulty);
    }

    if (powerTimer.current <= 0) {
      powerups.current.push({
        x: rand(20, W.current - 20),
        y: -30,
        r: 12,
        vy: rand(160, 220),
        type: Math.random() < 0.5 ? "magnet" : "slowmo",
      });
      powerTimer.current = rand(6, 10);
    }

    // Update stars
    const bx = basketX.current + basket.current.w / 2;
    const by = H.current - basket.current.h - 6;
    const br = basket.current.w * 0.5;

    stars.current.forEach((s) => {
      // Magnet effect
      if (magnet.current.active) {
        const angle = Math.atan2(by - s.y, bx - s.x);
        s.x += Math.cos(angle) * 220 * dt;
        s.y += Math.sin(angle) * 220 * dt;
      }
      s.y += s.vy * dt * slowFactor;
    });

    bombs.current.forEach((b) => (b.y += b.vy * dt * slowFactor));
    powerups.current.forEach((p) => (p.y += p.vy * dt * slowFactor));

    // Collisions
    const collideCircleRect = (cx, cy, cr, rx, ry, rw, rh) => {
      const testX = clamp(cx, rx, rx + rw);
      const testY = clamp(cy, ry, ry + rh);
      return dist(cx, cy, testX, testY) <= cr;
    };

    // Stars caught / missed
    stars.current = stars.current.filter((s) => {
      if (collideCircleRect(s.x, s.y, s.r, basketX.current, H.current - basket.current.h - 10, basket.current.w, basket.current.h)) {
        const add = s.worth * multiplier;
        setScore((sc) => sc + add);
        setMultiplier((m) => clamp(m + 0.1, 1, 5));
        return false;
      }
      if (s.y > H.current + 30) {
        setMultiplier(1);
        return false;
      }
      return true;
    });

    // Bombs hit / missed
    bombs.current = bombs.current.filter((b) => {
      if (collideCircleRect(b.x, b.y, b.r, basketX.current, H.current - basket.current.h - 10, basket.current.w, basket.current.h)) {
        setLives((lv) => {
          const nl = lv - 1;
          if (nl <= 0) gameOver();
          return nl;
        });
        setMultiplier(1);
        return false;
      }
      if (b.y > H.current + 40) return false;
      return true;
    });

    // Power-ups
    powerups.current = powerups.current.filter((p) => {
      if (collideCircleRect(p.x, p.y, p.r, basketX.current, H.current - basket.current.h - 10, basket.current.w, basket.current.h)) {
        if (p.type === "magnet") {
          magnet.current = { active: true, t: 7 };
        } else {
          slowmo.current = { active: true, t: 6 };
        }
        return false;
      }
      if (p.y > H.current + 40) return false;
      return true;
    });
  };

  const render = (ctx) => {
    // Background gradient
    const g = ctx.createLinearGradient(0, 0, 0, H.current);
    g.addColorStop(0, "#0b1022");
    g.addColorStop(1, "#121a3b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W.current, H.current);

    // Subtle stars bg
    for (let i = 0; i < 40; i++) {
      const x = ((i * 97) % W.current) + ((i * 19) % 13);
      const y = ((i * 57) % H.current) + ((i * 23) % 11);
      ctx.globalAlpha = 0.15;
      ctx.beginPath();
      ctx.arc(x, y, (i % 3) + 0.5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Ground glow
    ctx.fillStyle = "rgba(229,0,0,0.12)";
    ctx.fillRect(0, H.current - 70, W.current, 70);

    // Draw stars
    stars.current.forEach((s) => {
      ctx.save();
      const grd = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 1.6);
      if (s.worth === 5) {
        grd.addColorStop(0, "#fffbd1");
        grd.addColorStop(1, "#c9a400");
      } else {
        grd.addColorStop(0, "#ffffff");
        grd.addColorStop(1, "#64b5ff");
      }
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Draw bombs
    bombs.current.forEach((b) => {
      ctx.save();
      ctx.fillStyle = "#2e2e2e";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      // fuse
      ctx.strokeStyle = "#ffb300";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x + b.r * 0.3, b.y - b.r * 0.8);
      ctx.lineTo(b.x + b.r * 0.8, b.y - b.r * 1.2);
      ctx.stroke();
      ctx.restore();
    });

    // Draw powerups
    powerups.current.forEach((p) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.type === "magnet" ? "#ff4081" : "#00e5ff";
      ctx.fill();
      ctx.font = "bold 12px Inter, system-ui, -apple-system, Segoe UI, Roboto";
      ctx.fillStyle = "#0b1022";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.type === "magnet" ? "M" : "S", p.x, p.y + 0.5);
      ctx.restore();
    });

    // Basket
    const bx = basketX.current;
    const by = H.current - basket.current.h - 10;
    const bw = basket.current.w;
    const bh = basket.current.h;

    const grd2 = ctx.createLinearGradient(bx, by, bx, by + bh);
    grd2.addColorStop(0, "#1f2a44");
    grd2.addColorStop(1, "#0f172a");
    ctx.fillStyle = grd2;
    roundRect(ctx, bx, by, bw, bh, 10);
    ctx.fill();

    // Basket glow
    ctx.shadowBlur = 18;
    ctx.shadowColor = "rgba(100,181,255,0.35)";
    ctx.strokeStyle = "rgba(100,181,255,0.5)";
    ctx.lineWidth = 2;
    roundRect(ctx, bx, by, bw, bh, 10);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // HUD
    drawHUD(ctx);
  };

  const roundRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  const drawHUD = (ctx) => {
    // Top panel
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    roundRect(ctx, 10, 10, W.current - 20, 50, 12);
    ctx.fill();

    ctx.font = "600 16px Inter, system-ui, -apple-system, Segoe UI, Roboto";
    ctx.fillStyle = "#e2e8f0";
    ctx.textAlign = "left";
    ctx.fillText(`Score: ${score}`, 26, 40);
    ctx.fillText(`Best: ${best}`, 160, 40);
    ctx.fillText(`Lives: ${lives}`, 290, 40);
    ctx.fillText(`Time: ${timeLeft}s`, 410, 40);
    ctx.fillText(`x${multiplier.toFixed(1)}`, 520, 40);

    if (magnet.current.active) {
      ctx.fillStyle = "#ff80ab";
      ctx.fillText(`Magnet ${magnet.current.t.toFixed(0)}s`, W.current - 210, 40);
    }
    if (slowmo.current.active) {
      ctx.fillStyle = "#80eaff";
      ctx.fillText(`Slow-mo ${slowmo.current.t.toFixed(0)}s`, W.current - 100, 40);
    }

    if (!running) {
      // Center overlay
      ctx.fillStyle = "rgba(10,12,26,0.6)";
      ctx.fillRect(0, 0, W.current, H.current);
      ctx.textAlign = "center";
      ctx.fillStyle = "#e6edf7";
      ctx.font = "700 28px Inter, system-ui, -apple-system, Segoe UI, Roboto";
      ctx.fillText(best > 0 ? "Game Over" : "Catch The Falling Stars", W.current / 2, H.current / 2 - 40);
      ctx.font = "500 16px Inter, system-ui, -apple-system, Segoe UI, Roboto";
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText("← → yoki sichqoncha bilan savatni boshqar", W.current / 2, H.current / 2 - 10);
      ctx.fillText("Yulduzlarni tut • Bombadan qoch • Power-up to‘pla", W.current / 2, H.current / 2 + 14);
      ctx.fillText("Boshlash uchun START tugmasini bosing", W.current / 2, H.current / 2 + 38);
    } else if (paused) {
      ctx.fillStyle = "rgba(10,12,26,0.6)";
      ctx.fillRect(0, 0, W.current, H.current);
      ctx.textAlign = "center";
      ctx.fillStyle = "#e6edf7";
      ctx.font = "700 28px Inter";
      ctx.fillText("PAUSED", W.current / 2, H.current / 2 - 10);
      ctx.font = "500 16px Inter";
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText("Davom ettirish uchun PAUSE tugmasini yana bosing", W.current / 2, H.current / 2 + 20);
    }
  };

  return (
    <div className="game-wrap">
      <header className="topbar">
        <div className="brand">
          <span className="logo">★</span>
          <span>Falling Stars</span>
        </div>
        <div className="controls">
          {!running ? (
            <button className="btn primary" onClick={start}>Start</button>
          ) : (
            <button className="btn" onClick={restart}>Restart</button>
          )}
          <button className={`btn ${paused ? "warning" : ""}`} onClick={togglePause} disabled={!running}>
            {paused ? "Resume" : "Pause"}
          </button>
        </div>
      </header>

      <div className="board">
        <canvas ref={canvasRef} />
        <div className="legend">
          <span className="chip">Golden ★ = +5</span>
          <span className="chip danger">● Bomb = -1 life</span>
          <span className="chip mag">M = Magnet</span>
          <span className="chip slow">S = Slow-mo</span>
        </div>
      </div>

      <footer className="bottombar">
        <div className="stat">
          <label>Score</label>
          <strong>{score}</strong>
        </div>
        <div className="stat">
          <label>Best</label>
          <strong>{best}</strong>
        </div>
        <div className="stat">
          <label>Lives</label>
          <strong>{lives}</strong>
        </div>
        <div className="stat">
          <label>Time</label>
          <strong>{timeLeft}s</strong>
        </div>
        <div className="stat">
          <label>Multiplier</label>
          <strong>x{multiplier.toFixed(1)}</strong>
        </div>
      </footer>
    </div>
  );
}
