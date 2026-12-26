"use strict";

(() => {
  const COLS = 10;
  const ROWS = 20;
  const SIZE = 30;
  const COLORS = {
    I: "#55d9e8",
    O: "#f4ce58",
    T: "#ae8aff",
    S: "#81df82",
    Z: "#ff7187",
    J: "#6d9cff",
    L: "#ffa45e",
  };
  const SHAPES = {
    I: [[1, 1, 1, 1]],
    O: [[1, 1], [1, 1]],
    T: [[0, 1, 0], [1, 1, 1]],
    S: [[0, 1, 1], [1, 1, 0]],
    Z: [[1, 1, 0], [0, 1, 1]],
    J: [[1, 0, 0], [1, 1, 1]],
    L: [[0, 0, 1], [1, 1, 1]],
  };
  const canvas = document.querySelector("#game");
  const context = canvas.getContext("2d");
  const preview = document.querySelector("#next-piece");
  const previewContext = preview.getContext("2d");
  const scoreElement = document.querySelector("#score");
  const linesElement = document.querySelector("#lines");
  const levelElement = document.querySelector("#level");
  const bestElement = document.querySelector("#best-score");
  const overlay = document.querySelector("#board-message");
  const messageTitle = document.querySelector("#message-title");
  const startButton = document.querySelector("#start-button");
  const pauseButton = document.querySelector("#pause-button");
  const announcer = document.querySelector("#announcer");

  let board;
  let current;
  let next;
  let bag = [];
  let score = 0;
  let lines = 0;
  let level = 1;
  let best = readBest();
  let active = false;
  let paused = false;
  let lastTime = 0;
  let dropElapsed = 0;
  let animationId = 0;

  function readBest() {
    try {
      return Number(localStorage.getItem("blockfall-best")) || 0;
    } catch {
      return 0;
    }
  }

  function formatScore(value) {
    return String(value).padStart(6, "0");
  }

  function updateStats() {
    scoreElement.textContent = formatScore(score);
    linesElement.textContent = String(lines).padStart(2, "0");
    levelElement.textContent = String(level).padStart(2, "0");
    if (score > best) {
      best = score;
      try {
        localStorage.setItem("blockfall-best", String(best));
      } catch {
        // The game remains playable when browser storage is unavailable.
      }
    }
    bestElement.textContent = formatScore(best);
  }

  function refillBag() {
    bag = Object.keys(SHAPES);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
  }

  function makePiece(type) {
    const shape = SHAPES[type].map((row) => row.slice());
    return { type, shape, x: Math.floor((COLS - shape[0].length) / 2), y: 0 };
  }

  function randomPiece() {
    if (!bag.length) refillBag();
    return makePiece(bag.pop());
  }

  function drawCell(ctx, x, y, color, cellSize, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x * cellSize + 1, y * cellSize + 1, cellSize - 2, cellSize - 2);
    ctx.fillStyle = "rgba(255,255,255,.19)";
    ctx.fillRect(x * cellSize + 2, y * cellSize + 2, cellSize - 4, Math.max(2, cellSize * .12));
    ctx.globalAlpha = 1;
  }

  function drawBoard() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#10151f";
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.strokeStyle = "rgba(155,170,194,.055)";
    context.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
      context.beginPath();
      context.moveTo(x * SIZE + .5, 0);
      context.lineTo(x * SIZE + .5, canvas.height);
      context.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
      context.beginPath();
      context.moveTo(0, y * SIZE + .5);
      context.lineTo(canvas.width, y * SIZE + .5);
      context.stroke();
    }

    if (!board) return;
    board.forEach((row, y) => row.forEach((type, x) => {
      if (type) drawCell(context, x, y, COLORS[type], SIZE);
    }));

    if (!current) return;
    let ghostY = current.y;
    while (canPlace(current.shape, current.x, ghostY + 1)) ghostY++;
    current.shape.forEach((row, y) => row.forEach((cell, x) => {
      if (cell) drawCell(context, current.x + x, ghostY + y, COLORS[current.type], SIZE, .19);
    }));
    current.shape.forEach((row, y) => row.forEach((cell, x) => {
      if (cell) drawCell(context, current.x + x, current.y + y, COLORS[current.type], SIZE);
    }));
  }

  function drawNext() {
    previewContext.clearRect(0, 0, preview.width, preview.height);
    if (!next) return;
    const shape = next.shape;
    const cellSize = 21;
    const width = shape[0].length * cellSize;
    const height = shape.length * cellSize;
    const offsetX = (preview.width - width) / 2;
    const offsetY = (preview.height - height) / 2;
    shape.forEach((row, y) => row.forEach((cell, x) => {
      if (!cell) return;
      const px = offsetX + x * cellSize;
      const py = offsetY + y * cellSize;
      previewContext.fillStyle = COLORS[next.type];
      previewContext.fillRect(px + 1, py + 1, cellSize - 2, cellSize - 2);
      previewContext.fillStyle = "rgba(255,255,255,.2)";
      previewContext.fillRect(px + 2, py + 2, cellSize - 4, 3);
    }));
  }

  function canPlace(shape, x, y) {
    return shape.every((row, rowIndex) => row.every((cell, columnIndex) => {
      if (!cell) return true;
      const boardX = x + columnIndex;
      const boardY = y + rowIndex;
      return boardX >= 0 && boardX < COLS && boardY < ROWS &&
        (boardY < 0 || !board[boardY][boardX]);
    }));
  }

  function rotate(shape) {
    return shape[0].map((_, column) => shape.map((row) => row[column]).reverse());
  }

  function rotateCurrent() {
    if (!active || paused || !current) return;
    const rotated = rotate(current.shape);
    for (const offset of [0, -1, 1, -2, 2]) {
      if (canPlace(rotated, current.x + offset, current.y)) {
        current.shape = rotated;
        current.x += offset;
        drawBoard();
        return;
      }
    }
  }

  function spawnPiece() {
    current = next;
    next = randomPiece();
    drawNext();
    if (!canPlace(current.shape, current.x, current.y)) finishGame();
    drawBoard();
  }

  function lockPiece() {
    current.shape.forEach((row, y) => row.forEach((cell, x) => {
      if (cell && current.y + y >= 0) board[current.y + y][current.x + x] = current.type;
    }));

    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (board[y].every(Boolean)) {
        board.splice(y, 1);
        board.unshift(Array(COLS).fill(null));
        cleared++;
        y++;
      }
    }
    if (cleared) {
      const points = [0, 100, 300, 500, 800][cleared] * level;
      score += points;
      lines += cleared;
      level = Math.floor(lines / 10) + 1;
      announcer.textContent = cleared === 4 ? "Tetris! Four lines cleared." : `${cleared} line${cleared === 1 ? "" : "s"} cleared.`;
      updateStats();
    }
    spawnPiece();
  }

  function stepDown(soft = false) {
    if (!active || paused || !current) return;
    if (canPlace(current.shape, current.x, current.y + 1)) {
      current.y++;
      if (soft) {
        score++;
        updateStats();
      }
    } else {
      lockPiece();
    }
    dropElapsed = 0;
    drawBoard();
  }

  function hardDrop() {
    if (!active || paused || !current) return;
    let distance = 0;
    while (canPlace(current.shape, current.x, current.y + 1)) {
      current.y++;
      distance++;
    }
    score += distance * 2;
    updateStats();
    lockPiece();
  }

  function movePiece(direction) {
    if (!active || paused || !current) return;
    if (canPlace(current.shape, current.x + direction, current.y)) {
      current.x += direction;
      drawBoard();
    }
  }

  function frame(time = 0) {
    if (!active) return;
    const delta = Math.min(time - lastTime, 100);
    lastTime = time;
    if (!paused) {
      dropElapsed += delta;
      const interval = Math.max(90, 800 * Math.pow(.82, level - 1));
      if (dropElapsed >= interval) stepDown();
      drawBoard();
    }
    animationId = requestAnimationFrame(frame);
  }

  function startGame() {
    cancelAnimationFrame(animationId);
    board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    bag = [];
    score = 0;
    lines = 0;
    level = 1;
    paused = false;
    active = true;
    dropElapsed = 0;
    lastTime = performance.now();
    next = randomPiece();
    updateStats();
    spawnPiece();
    overlay.classList.add("is-hidden");
    pauseButton.disabled = false;
    pauseButton.innerHTML = '<span aria-hidden="true">Ⅱ</span> Pause <span class="button-shortcut">P</span>';
    announcer.textContent = "Game started.";
    animationId = requestAnimationFrame(frame);
  }

  function finishGame() {
    active = false;
    paused = false;
    cancelAnimationFrame(animationId);
    overlay.classList.remove("is-hidden");
    messageTitle.innerHTML = "Game<br>over.";
    startButton.innerHTML = 'Play again <span aria-hidden="true">↗</span>';
    pauseButton.disabled = true;
    drawBoard();
    announcer.textContent = `Game over. Final score ${score}.`;
  }

  function togglePause() {
    if (!active) return;
    paused = !paused;
    overlay.classList.toggle("is-hidden", !paused);
    messageTitle.innerHTML = "Take a<br>breather.";
    startButton.innerHTML = 'Resume game <span aria-hidden="true">↗</span>';
    pauseButton.innerHTML = paused
      ? '<span aria-hidden="true">▶</span> Resume <span class="button-shortcut">P</span>'
      : '<span aria-hidden="true">Ⅱ</span> Pause <span class="button-shortcut">P</span>';
    announcer.textContent = paused ? "Game paused." : "Game resumed.";
    if (!paused) lastTime = performance.now();
    drawBoard();
  }

  function activate(action) {
    if (!active) {
      startGame();
      if (action === "rotate") rotateCurrent();
      else if (action === "left") movePiece(-1);
      else if (action === "right") movePiece(1);
      else if (action === "down") stepDown(true);
      else if (action === "hard-drop") hardDrop();
      return;
    }
    if (action === "left") movePiece(-1);
    else if (action === "right") movePiece(1);
    else if (action === "rotate") rotateCurrent();
    else if (action === "down") stepDown(true);
    else if (action === "hard-drop") hardDrop();
  }

  document.addEventListener("keydown", (event) => {
    const keyActions = {
      ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", ArrowUp: "rotate",
      " ": "hard-drop", x: "rotate", X: "rotate",
    };
    if (keyActions[event.key]) {
      event.preventDefault();
      activate(keyActions[event.key]);
    } else if (event.key.toLowerCase() === "p") {
      event.preventDefault();
      if (!active) startGame();
      else togglePause();
    } else if (event.key.toLowerCase() === "r") {
      event.preventDefault();
      startGame();
    }
  });

  startButton.addEventListener("click", () => {
    if (paused) togglePause();
    else startGame();
  });
  pauseButton.addEventListener("click", togglePause);
  document.querySelector("#restart-button").addEventListener("click", startGame);
  document.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => activate(button.dataset.action));
  });

  updateStats();
  drawBoard();
  drawNext();
})();
