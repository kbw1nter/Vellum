pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const RECENT_STORAGE_KEY = "vellum_recent_files";
const MAX_RECENTS = 6;

let pdfDoc = null;
let currentPage = 1;
let scale = 0.7;
let currentShelfFilePath = null;

const homeView = document.getElementById("home-view");
const readerView = document.getElementById("reader-view");
const dropZone = document.getElementById("drop-zone");
const canvas = document.getElementById("pdf-canvas");
const ctx = canvas.getContext("2d");

// ===== PERSISTÊNCIA DOS RECENT FILES =====
function getRecentFiles() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveRecentFile(entry) {
  let list = getRecentFiles().filter((item) => item.path !== entry.path);
  list.unshift(entry);
  if (list.length > MAX_RECENTS) list = list.slice(0, MAX_RECENTS);
  localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list));
  renderHomeRecents();
}

function removeRecentFile(filePath) {
  const list = getRecentFiles().filter((item) => item.path !== filePath);
  localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list));
  renderHomeRecents();
}

function formatName(filename) {
  return filename.replace(/\.pdf$/i, "");
}

function updateShelfPreview(item, index, total) {
  const coverImg = document.getElementById("shelf-cover-img");
  const emptyCard = document.getElementById("shelf-empty");
  const docName = document.getElementById("shelf-doc-name");
  const counter = document.getElementById("shelf-counter");

  if (!item) {
    currentShelfFilePath = null;
    coverImg.classList.add("hidden");
    emptyCard.classList.remove("hidden");
    docName.textContent = "NO RECENT EDITION";
    counter.textContent = "00 / 00";
    return;
  }

  currentShelfFilePath = item.path;
  coverImg.src = item.cover;
  coverImg.classList.remove("hidden");
  emptyCard.classList.add("hidden");
  docName.textContent = formatName(item.name);
  counter.textContent = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
}

function renderHomeRecents() {
  const list = getRecentFiles();
  const container = document.getElementById("recent-list");
  const countEl = document.getElementById("recent-count");

  countEl.textContent = String(list.length).padStart(2, "0");
  container.innerHTML = "";

  if (list.length === 0) {
    container.innerHTML = `<div class="recent-empty">Nenhum PDF aberto ainda.</div>`;
    updateShelfPreview(null, 0, 0);
    return;
  }

  // Mostra o primeiro (mais recente) na estante à direita
  updateShelfPreview(list[0], 0, list.length);

  list.forEach((item, index) => {
    const card = document.createElement("button");
    card.className = "recent-card";
    card.type = "button";
    card.innerHTML = `
      <img class="recent-thumb" src="${item.cover}" alt="" />
      <div class="recent-meta">
        <strong>${formatName(item.name)}</strong>
        <span>PDF · ${item.numPages} pages</span>
      </div>
      <span class="recent-arrow">→</span>
    `;

    // Ao passar o mouse, atualiza a capa na estante à direita
    card.addEventListener("mouseenter", () => updateShelfPreview(item, index, list.length));
    card.addEventListener("click", () => openRecentByPath(item.path));

    container.appendChild(card);
  });
}

// Clicar na capa da estante abre o PDF em destaque
document.getElementById("shelf-card").addEventListener("click", () => {
  if (currentShelfFilePath) openRecentByPath(currentShelfFilePath);
});

async function openRecentByPath(filePath) {
  const result = await window.vellumAPI.readPdfFile(filePath);
  if (!result) {
    alert("Este arquivo foi movido ou removido do seu computador.");
    removeRecentFile(filePath);
    return;
  }
  await loadPDFFromBytes(result.data, result.name, result.path);
}

// ===== ABRIR ARQUIVO (DIÁLOGO NATIVO OU DRAG & DROP) =====
async function openFileDialog() {
  const result = await window.vellumAPI.openPdfDialog();
  if (result) {
    await loadPDFFromBytes(result.data, result.name, result.path);
  }
}

document.getElementById("btn-choose-file").addEventListener("click", openFileDialog);
document.getElementById("btn-open-top").addEventListener("click", openFileDialog);
document.getElementById("btn-go-home").addEventListener("click", () => {
  readerView.classList.add("hidden");
  homeView.classList.remove("hidden");
  renderHomeRecents();
});

dropZone.addEventListener("click", openFileDialog);
dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
dropZone.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (file && file.name.toLowerCase().endsWith(".pdf")) {
    const buffer = await file.arrayBuffer();
    await loadPDFFromBytes(new Uint8Array(buffer), file.name, file.path || null);
  }
});

// ===== GERAR CAPA (PÁGINA 1) PARA SALVAR NOS RECENTES =====
async function generateCoverThumbnail(doc) {
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 0.6 });
  const tempCanvas = document.createElement("canvas");
  tempCanvas.width = viewport.width;
  tempCanvas.height = viewport.height;
  await page.render({ canvasContext: tempCanvas.getContext("2d"), viewport }).promise;
  return tempCanvas.toDataURL("image/jpeg", 0.8);
}

// ===== CARREGAR PDF =====
async function loadPDFFromBytes(bytes, fileName, filePath) {
  try {
    pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(bytes) }).promise;
    currentPage = 1;

    document.getElementById("doc-title").textContent = fileName;
    document.getElementById("thumb-count").textContent = pdfDoc.numPages;

    // 1. Primeiro exibe o leitor para que o .pdf-stage tenha tamanho real
    homeView.classList.add("hidden");
    readerView.classList.remove("hidden");

    // 2. Agora calcula o scale com as dimensões reais da janela
    const firstPage = await pdfDoc.getPage(1);
    const unscaled = firstPage.getViewport({ scale: 1 });
    const stage = document.querySelector(".pdf-stage");
    const maxW = stage.clientWidth - 190; // Desconta a moldura mais larga nas laterais
    const maxH = stage.clientHeight - 96; // Deixa margem em cima e embaixo
    scale = Math.max(0.25, Math.min(0.65, maxW / unscaled.width, maxH / unscaled.height));

    // 3. Renderiza a página 1
    await renderPage(currentPage);

    // 4. Salva nos Recent Files com a capa da página 1
    if (filePath) {
      const cover = await generateCoverThumbnail(pdfDoc);
      saveRecentFile({
        name: fileName,
        path: filePath,
        numPages: pdfDoc.numPages,
        cover,
      });
    }

    // 5. Carrega miniaturas laterais em segundo plano
    renderThumbnails();
  } catch (err) {
    console.error("Erro ao abrir PDF:", err);
    alert("Não foi possível abrir este PDF.");
  }
}

// ===== RENDERIZAR PÁGINA (RETINA / NÍTIDA) =====
async function renderPage(num) {
  if (!pdfDoc) return;
  const page = await pdfDoc.getPage(num);

  const outputScale = window.devicePixelRatio || 2;
  const viewport = page.getViewport({ scale });

  canvas.width = Math.floor(viewport.width * outputScale);
  canvas.height = Math.floor(viewport.height * outputScale);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;

  await page.render({
    canvasContext: ctx,
    transform,
    viewport,
  }).promise;

  document.getElementById("page-status-top").textContent = `Page ${num} of ${pdfDoc.numPages}`;
  document.getElementById("page-status-bottom").textContent = `${num} of ${pdfDoc.numPages}`;
  document.getElementById("zoom-label").value = `${Math.round(scale * 100)}%`;

  updateFooter();

  const sidebar = document.querySelector(".sidebar");
  document.querySelectorAll(".thumb-item").forEach((el, idx) => {
    const isActive = idx + 1 === num;
    el.classList.toggle("active", isActive);
    if (isActive && sidebar) {
      const targetTop =
        el.offsetTop - sidebar.clientHeight / 2 + el.clientHeight / 2;
      sidebar.scrollTo({
        top: Math.max(0, targetTop),
        behavior: "smooth",
      });
    }
  });
}

// ===== MINIATURAS LATERAIS =====
async function renderThumbnails() {
  const container = document.getElementById("thumbnails-container");
  container.innerHTML = "";
  const outputScale = window.devicePixelRatio || 2;

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale: 0.25 });

    const item = document.createElement("div");
    item.className = "thumb-item";
    if (i === currentPage) item.classList.add("active");
    item.onclick = () => {
      currentPage = i;
      renderPage(currentPage);
    };

    const thumbCanvas = document.createElement("canvas");
    thumbCanvas.width = Math.floor(viewport.width * outputScale);
    thumbCanvas.height = Math.floor(viewport.height * outputScale);
    thumbCanvas.style.width = "100%";
    thumbCanvas.style.height = "auto";

    const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;
    await page.render({
      canvasContext: thumbCanvas.getContext("2d"),
      transform,
      viewport,
    }).promise;

    const label = document.createElement("div");
    label.textContent = i;

    item.appendChild(thumbCanvas);
    item.appendChild(label);
    container.appendChild(item);
  }
}

// ===== NAVEGAÇÃO, ZOOM E FIT TO WINDOW =====
document.getElementById("btn-prev").onclick = () => {
  if (pdfDoc && currentPage > 1) renderPage(--currentPage);
};
document.getElementById("btn-next").onclick = () => {
  if (pdfDoc && currentPage < pdfDoc.numPages) renderPage(++currentPage);
};
const ZOOM_STEP = 0.05; // 5% por clique (troque para 0.01 se quiser 1%)
const MIN_ZOOM = 0.25;  // 25%
const MAX_ZOOM = 2.5;   // 250%

function setZoom(newScale) {
  if (!pdfDoc) return;
  scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(newScale * 100) / 100));
  renderPage(currentPage);
}

document.getElementById("btn-zoom-in").onclick = () => setZoom(scale + ZOOM_STEP);
document.getElementById("btn-zoom-out").onclick = () => setZoom(scale - ZOOM_STEP);

const zoomInput = document.getElementById("zoom-label");
zoomInput.addEventListener("focus", () => {
  zoomInput.value = String(Math.round(scale * 100));
  zoomInput.select();
});

function applyTypedZoom() {
  const parsed = parseFloat(zoomInput.value.replace("%", "").trim());
  if (!isNaN(parsed)) {
    setZoom(parsed / 100);
  } else {
    zoomInput.value = `${Math.round(scale * 100)}%`;
  }
}

zoomInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    zoomInput.blur(); // aciona o blur abaixo e aplica o zoom
  } else if (e.key === "Escape") {
    zoomInput.value = `${Math.round(scale * 100)}%`;
    zoomInput.blur();
  }
});

zoomInput.addEventListener("blur", applyTypedZoom);

const btnFit = document.getElementById("btn-fit");
if (btnFit) {
  btnFit.addEventListener("click", async () => {
    if (!pdfDoc) return;
    const stage = document.querySelector(".pdf-stage");
    const page = await pdfDoc.getPage(currentPage);
    const unscaledViewport = page.getViewport({ scale: 1 });

    const availableWidth = stage.clientWidth - 190;
    const availableHeight = stage.clientHeight - 96;

    scale = Math.max(
      0.25,
      Math.min(0.65, availableWidth / unscaledViewport.width, availableHeight / unscaledViewport.height)
    );
    renderPage(currentPage);
  });
}

document.addEventListener("keydown", (e) => {
  if (!pdfDoc || readerView.classList.contains("hidden")) return;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
    if (currentPage < pdfDoc.numPages) {
      e.preventDefault();
      renderPage(++currentPage);
    }
  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
    if (currentPage > 1) {
      e.preventDefault();
      renderPage(--currentPage);
    }
  }
});

// ===== MENU DE TEMAS (COM PERSISTÊNCIA) =====
const THEME_STORAGE_KEY = "vellum_theme";
const themeMenu = document.getElementById("theme-menu");

function applyTheme(theme) {
  const selectedTheme = theme === "noir" ? "noir" : "lace";
  document.body.setAttribute("data-theme", selectedTheme);
  document.querySelectorAll("[data-set-theme]").forEach((b) => {
    b.classList.toggle("active", b.dataset.setTheme === selectedTheme);
  });
  localStorage.setItem(THEME_STORAGE_KEY, selectedTheme);
  updateFooter();
}

document.getElementById("btn-theme-toggle").onclick = () => themeMenu.classList.toggle("hidden");
document.getElementById("btn-close-menu").onclick = () => themeMenu.classList.add("hidden");

document.querySelectorAll("[data-set-theme]").forEach((btn) => {
  btn.onclick = () => {
    applyTheme(btn.dataset.setTheme);
    themeMenu.classList.add("hidden");
  };
});

function updateFooter() {
  const themeName = document.body.getAttribute("data-theme") === "noir" ? "Vellum Noir" : "Vellum Lace";
  const count = pdfDoc ? pdfDoc.numPages : 0;
  document.getElementById("footer-info").textContent = `${count} pages • ${themeName}`;
}

const toggleSidebarBtn = document.getElementById('toggle-sidebar-btn');
const readerBody = document.querySelector('.reader-body');

if (toggleSidebarBtn && readerBody) {
  toggleSidebarBtn.addEventListener('click', () => {
    readerBody.classList.toggle('sidebar-hidden');
  });
}

// ===== PESQUISA NO PDF =====
const searchBar = document.getElementById("search-bar");
const searchInput = document.getElementById("search-input");
const searchCount = document.getElementById("search-count");
const btnSearchToggle = document.getElementById("btn-search-toggle");
const btnSearchPrev = document.getElementById("btn-search-prev");
const btnSearchNext = document.getElementById("btn-search-next");
const btnSearchClose = document.getElementById("btn-search-close");

let searchMatches = []; // guarda os números das páginas com resultado
let searchIndex = -1;
let lastQuery = "";

function openSearchBar() {
  if (!pdfDoc) return;
  themeMenu.classList.add("hidden");
  searchBar.classList.remove("hidden");
  searchInput.focus();
  searchInput.select();
}

function closeSearchBar() {
  searchBar.classList.add("hidden");
  searchCount.textContent = "0/0";
  searchMatches = [];
  searchIndex = -1;
  lastQuery = "";
}

async function runSearch(query) {
  const clean = query.trim().toLowerCase();
  if (!pdfDoc || !clean) {
    searchMatches = [];
    searchIndex = -1;
    lastQuery = "";
    searchCount.textContent = "0/0";
    return;
  }

  lastQuery = clean;
  searchMatches = [];
  searchCount.textContent = "...";

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map((item) => item.str).join(" ").toLowerCase();
    if (pageText.includes(clean)) {
      searchMatches.push(i);
    }
  }

  if (searchMatches.length === 0) {
    searchIndex = -1;
    searchCount.textContent = "0/0";
    return;
  }

  searchIndex = 0;
  currentPage = searchMatches[searchIndex];
  await renderPage(currentPage);
  searchCount.textContent = `${searchIndex + 1}/${searchMatches.length}`;
}

async function goToSearchResult(step) {
  if (searchMatches.length === 0) return;
  searchIndex = (searchIndex + step + searchMatches.length) % searchMatches.length;
  currentPage = searchMatches[searchIndex];
  await renderPage(currentPage);
  searchCount.textContent = `${searchIndex + 1}/${searchMatches.length}`;
}

btnSearchToggle.addEventListener("click", () => {
  if (searchBar.classList.contains("hidden")) openSearchBar();
  else closeSearchBar();
});

btnSearchClose.addEventListener("click", closeSearchBar);
btnSearchNext.addEventListener("click", () => goToSearchResult(1));
btnSearchPrev.addEventListener("click", () => goToSearchResult(-1));

searchInput.addEventListener("keydown", async (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    const q = searchInput.value.trim().toLowerCase();
    if (q !== lastQuery) {
      await runSearch(q);
    } else {
      await goToSearchResult(e.shiftKey ? -1 : 1);
    }
  } else if (e.key === "Escape") {
    closeSearchBar();
  }
});

// Atalho Cmd+F / Ctrl+F para abrir a busca no leitor
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
    if (!pdfDoc || readerView.classList.contains("hidden")) return;
    e.preventDefault();
    openSearchBar();
  }
});

// Restaura o tema salvo ao abrir o app
applyTheme(localStorage.getItem(THEME_STORAGE_KEY) || "lace");

// Inicializa os Recent Files ao abrir o app
renderHomeRecents();