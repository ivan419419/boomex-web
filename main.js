import { player, updatePlayer, initPlayer, takeDamage, resetPlayer } from './player.js';
import { updateBombs, drawBombs, drawExplosions, placeBomb, resetBombs, getScore, resetScore } from './bomb.js';
import { Enemy } from './enemy.js';
import { generateMaze } from './maze.js';
import { resetHazards, updateHazards, drawHazards } from './hazards.js';
import { loadProgress, saveProgress } from './progress.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const telegram = window.Telegram?.WebApp;
if (telegram) { telegram.ready(); telegram.expand(); }


export const tileSize = 32;
export const columns = 13;
export const rows = 21; // arena mais alta: aproveita a tela do celular

canvas.width = columns * tileSize;
canvas.height = rows * tileSize;

// 0 = corredor, 1 = parede fixa, 2 = bloco destrutível.
const MAX_LEVEL = 25;
let level = loadProgress().unlockedLevel;
let scoreSaved = false;
let maze;
export let map = [];
const enemies = [];
function populateLevel() {
  // Curva de dificuldade (pedido de Ivan, 17/12/2026): poucos inimigos e
  // fantasminhas bem devagar no começo; quantidade e velocidade sobem aos
  // poucos conforme as fases avançam. Jogador = 3.2 de velocidade.
  // Fase 1: 2 inimigos a ~0,42-0,44 (13-14% do jogador).
  // Fase 25: 8 inimigos a ~1,02-1,13 (32-35% do jogador).
  const enemyCount = Math.min(8, 2 + Math.floor((level - 1) / 3));
  const enemyBaseSpeed = 0.42 + 0.025 * (level - 1);
  maze = generateMaze(columns, rows, Math.random, enemyCount);
  map.splice(0, map.length, ...maze.map);
  enemies.splice(0, enemies.length, ...maze.enemySpawns.map((p, i) =>
    new Enemy(p.x * tileSize + 16, p.y * tileSize + 16, tileSize, enemyBaseSpeed + i * 0.015)));
  resetHazards(map, maze.start, level);
}
populateLevel();

let lastTime = 0;
let bombCooldown = 0;
let finished = false;

function dropBomb() {
  if (finished || player.isDead || bombCooldown > 0) return;
  placeBomb(map, tileSize);
  bombCooldown = 500;
}

document.getElementById('bombButton')?.addEventListener('click', (event) => {
  event.preventDefault();
  if (!finished) dropBomb();
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space') {
    event.preventDefault();
    if (finished) restartGame();
    else if (!event.repeat) dropBomb();
  }
});

function checkPlayerEnemyCollision() {
  for (const enemy of enemies) {
    if (Math.abs(player.x - enemy.x) < 22 && Math.abs(player.y - enemy.y) < 22) {
      takeDamage();
    }
  }
}

// Visual arcade clássico: temas claros e coloridos que mudam a cada 5 fases.
const THEMES = [
  { floorA:'#a8e063', floorB:'#8fd14f', speck:'#6db33f', wall:'#90a4ae', wallTop:'#cfd8dc', wallEdge:'#546e7a', crate:'#ffb74d', crateEdge:'#8d5a13', decor:'#ff5da2' },
  { floorA:'#ffe0a3', floorB:'#ffd27d', speck:'#e0aa4e', wall:'#b08968', wallTop:'#e6ccb2', wallEdge:'#7f5539', crate:'#ef8354', crateEdge:'#8d3b13', decor:'#2ec4b6' },
  { floorA:'#ffd6ec', floorB:'#ffb3dd', speck:'#f78fb3', wall:'#b388ff', wallTop:'#e1bee7', wallEdge:'#6a4c93', crate:'#ffd93b', crateEdge:'#9c7a00', decor:'#ff5da2' },
  { floorA:'#b3e5fc', floorB:'#81d4fa', speck:'#4fc3f7', wall:'#4db6ac', wallTop:'#b2dfdb', wallEdge:'#00695c', crate:'#ffb74d', crateEdge:'#8d5a13', decor:'#ff7043' },
  { floorA:'#ffcc9e', floorB:'#ffb27d', speck:'#f08a4b', wall:'#8d6e63', wallTop:'#d7ccc8', wallEdge:'#4e342e', crate:'#aed581', crateEdge:'#558b2f', decor:'#ffd93b' },
];
function tileHash(x, y) { let h = (x * 374761393 + y * 668265263) ^ (level * 974634); h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967295; }

function drawMap() {
  const theme = THEMES[Math.floor((level - 1) / 5) % THEMES.length];
  const now = performance.now();
  ctx.fillStyle = theme.floorA;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const tile = map[y][x];
      const px = x * tileSize;
      const py = y * tileSize;
      const h = tileHash(x, y);

      // Piso claro quadriculado
      ctx.fillStyle = (x + y) % 2 === 0 ? theme.floorA : theme.floorB;
      ctx.fillRect(px, py, tileSize, tileSize);

      if (tile === 0) {
        // Corredores vivos: pontinhos, tufinhos e flores/brilhos animados
        ctx.fillStyle = theme.speck;
        ctx.beginPath();
        ctx.arc(px + 6 + h * 20, py + 7 + ((h * 37) % 18), 1.6, 0, Math.PI * 2);
        ctx.arc(px + 24 - h * 14, py + 25 - ((h * 53) % 16), 1.3, 0, Math.PI * 2);
        ctx.fill();
        if (h > 0.86) {
          // florzinha que balança
          const sway = Math.sin(now / 380 + h * 20) * 1.6;
          const fx = px + 10 + h * 12, fy = py + 20;
          ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(fx, fy + 6); ctx.quadraticCurveTo(fx + sway, fy + 2, fx + sway, fy - 2); ctx.stroke();
          ctx.fillStyle = theme.decor;
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 + now / 2400;
            ctx.beginPath(); ctx.arc(fx + sway + Math.cos(a) * 3.2, fy - 4 + Math.sin(a) * 3.2, 2.4, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = '#fff176';
          ctx.beginPath(); ctx.arc(fx + sway, fy - 4, 2, 0, Math.PI * 2); ctx.fill();
        } else if (h > 0.72) {
          // brilho pulsante
          const tw = 0.35 + 0.3 * Math.sin(now / 300 + h * 40);
          ctx.save(); ctx.globalAlpha = Math.max(0.12, tw); ctx.fillStyle = '#ffffff';
          const sx = px + 8 + h * 16, sy = py + 9 + ((h * 71) % 14);
          ctx.beginPath();
          ctx.moveTo(sx, sy - 4); ctx.lineTo(sx + 1.4, sy - 1.4); ctx.lineTo(sx + 4, sy); ctx.lineTo(sx + 1.4, sy + 1.4);
          ctx.lineTo(sx, sy + 4); ctx.lineTo(sx - 1.4, sy + 1.4); ctx.lineTo(sx - 4, sy); ctx.lineTo(sx - 1.4, sy - 1.4);
          ctx.closePath(); ctx.fill(); ctx.restore();
        } else if (h < 0.18) {
          // tufinho de grama/risquinhos
          ctx.strokeStyle = theme.speck; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
          const gx = px + 9 + h * 60, gy = py + 24;
          ctx.beginPath();
          ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 5);
          ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 3, gy - 6);
          ctx.moveTo(gx + 6, gy); ctx.lineTo(gx + 8, gy - 5);
          ctx.stroke();
        }
      }

      if (tile === 1) {
        // Bloco sólido arcade com bevel e brilho
        ctx.fillStyle = theme.wallEdge;
        ctx.fillRect(px, py, tileSize, tileSize);
        ctx.fillStyle = theme.wall;
        ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 5);
        ctx.fillStyle = theme.wallTop;
        ctx.fillRect(px + 2, py + 2, tileSize - 4, 7);
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.fillRect(px + 4, py + 3, 10, 3);
        ctx.fillStyle = theme.wallEdge;
        ctx.beginPath();
        ctx.arc(px + 7, py + 22, 1.8, 0, Math.PI * 2);
        ctx.arc(px + tileSize - 7, py + 22, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      if (tile === 2) {
        // Caixote destrutível de madeira clara
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 2;
        ctx.fillStyle = theme.crate;
        ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
        ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        ctx.strokeStyle = theme.crateEdge; ctx.lineWidth = 2.4;
        ctx.strokeRect(px + 3, py + 3, tileSize - 6, tileSize - 6);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px + 3, py + 3); ctx.lineTo(px + tileSize - 3, py + tileSize - 3);
        ctx.moveTo(px + tileSize - 3, py + 3); ctx.lineTo(px + 3, py + tileSize - 3);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.5)';
        ctx.fillRect(px + 4, py + 4, tileSize - 8, 4);
        ctx.restore();
      }
    }
  }
}

function drawHud() {
  ctx.fillStyle = 'rgba(255, 248, 225, 0.95)';
  ctx.fillRect(0, 0, canvas.width, 34);

  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#c62828';
  ctx.fillText(`FASE ${String(level).padStart(2,'0')}`, 10, 22);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#6d3b00';
  ctx.fillText(`PTS ${String(getScore()).padStart(5,'0')}`, canvas.width / 2, 22);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ad1457';
  ctx.fillText(`VIDAS ${'❤'.repeat(Math.max(0, player.lives))} ` + ` ${player.lives}`, canvas.width - 10, 22);
}

function showEndScreen(title, color, subtitle) {
  finished = true;
  const button = document.getElementById('restartButton');
  button.hidden = false;
  button.textContent = title.includes('COMPLETA') ? 'JOGAR DO INÍCIO' : (title.includes('CONCLUÍDA') ? (level >= MAX_LEVEL ? 'VER FINAL' : 'PRÓXIMA FASE') : 'TENTAR DE NOVO');
  ctx.fillStyle = 'rgba(74, 36, 0, 0.78)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.font = 'bold 28px monospace';
  ctx.fillText(title, canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = '#fff8e1';
  ctx.font = '13px monospace';
  ctx.fillText(subtitle, canvas.width / 2, canvas.height / 2 + 32);
  ctx.textAlign = 'left';
}

function gameLoop(timestamp) {
  if (document.hidden) { lastTime = 0; if (!finished) requestAnimationFrame(gameLoop); return; }
  const deltaTime = lastTime ? Math.min(timestamp - lastTime, 50) : 16.667;
  lastTime = timestamp;
  bombCooldown = Math.max(0, bombCooldown - deltaTime);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawMap();
  drawHazards(ctx);
  drawHud();

  updateBombs(map, enemies, tileSize, columns, rows, deltaTime);
  drawBombs(ctx, tileSize);
  drawExplosions(ctx, tileSize);

  for (const enemy of enemies) {
    enemy.update(map, columns, rows, deltaTime, player);
    enemy.draw(ctx);
  }

  updateHazards(deltaTime, map);
  checkPlayerEnemyCollision();
  updatePlayer(deltaTime);

  if (enemies.length === 0 && !player.isDead && !finished) {
    if (!scoreSaved) { saveProgress({score:getScore(),completedLevel:level}); scoreSaved=true; }
    const finalCampaign = level >= MAX_LEVEL;
    showEndScreen(finalCampaign ? 'CAMPANHA COMPLETA!' : `FASE ${level} CONCLUÍDA`, '#a8e063', `PONTOS ${getScore()} • REC ${loadProgress().bestScore}`);
  } else if (player.isDead && !finished) {
    if (!scoreSaved) { saveProgress({score:getScore(),gameEnded:true}); scoreSaved=true; }
    showEndScreen('GAME OVER', '#ff8fab', `PONTOS ${getScore()} • REC ${loadProgress().bestScore}`);
  }

  if (!finished) requestAnimationFrame(gameLoop);
}

function restartGame() {
  if (!finished) return;
  const isGameOver = player.isDead;
  const completedCampaign = enemies.length === 0 && !isGameOver && level >= MAX_LEVEL;
  if (isGameOver) { level = loadProgress().unlockedLevel; resetScore(); }
  else if (completedCampaign) { level = 1; resetScore(); }
  else level = Math.min(MAX_LEVEL, level + 1);
  resetPlayer(isGameOver || completedCampaign); resetBombs(); bombCooldown=0; lastTime=0; finished=false; scoreSaved=false;
  populateLevel();
  document.getElementById('restartButton').hidden = true;
  requestAnimationFrame(gameLoop);
}

document.getElementById('restartButton').addEventListener('click', restartGame);

function init() {
  initPlayer(map, tileSize, columns, rows);
  requestAnimationFrame(gameLoop);
}

window.BOOMEX = { player, enemies, get level() { return level; } };
init();
