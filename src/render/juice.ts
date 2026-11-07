import { Container, Graphics } from 'pixi.js';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  radius: number;
  color: number;
}

/**
 * Cheap, pooled particle bursts. Pure presentation: it never reads or writes
 * game state.
 */
export class BurstLayer {
  readonly container = new Container();
  private readonly graphics = new Graphics();
  private readonly particles: Particle[] = [];

  constructor() {
    this.container.addChild(this.graphics);
    this.graphics.eventMode = 'none';
  }

  spawn(x: number, y: number, color: number, amount = 14): void {
    for (let index = 0; index < amount; index += 1) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6;
      const speed = 180 + Math.random() * 320;
      const life = 320 + Math.random() * 260;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        radius: 4 + Math.random() * 7,
        color,
      });
    }
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const particle = this.particles[index]!;
      particle.life -= dtMs;
      if (particle.life <= 0) {
        this.particles.splice(index, 1);
        continue;
      }
      particle.vy += 1400 * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
    this.render();
  }

  private render(): void {
    this.graphics.clear();
    for (const particle of this.particles) {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      this.graphics
        .circle(particle.x, particle.y, particle.radius * alpha)
        .fill({ color: particle.color, alpha });
    }
  }

  destroy(): void {
    this.particles.length = 0;
    this.container.destroy({ children: true });
  }
}
