(() => {
  "use strict";

  const STORAGE_KEY = "dream_recorder_entries_v1";
  const REMOVE_ANIMATION_MS = 280;
  const TOAST_DURATION_MS = 3800;

  // DOM Elements
  const starsContainer = document.getElementById("stars");
  const dreamForm = document.getElementById("dream-form");
  const titleInput = document.getElementById("dream-title");
  const descriptionInput = document.getElementById("dream-description");
  const charCountEl = document.getElementById("char-count");
  const formErrorEl = document.getElementById("form-error");
  const searchInput = document.getElementById("search-input");
  const clearSearchBtn = document.getElementById("clear-search-btn");
  const resetSearchBtn = document.getElementById("reset-search-btn");
  const dreamCountEl = document.getElementById("dream-count");
  const dreamsListEl = document.getElementById("dreams-list");
  const emptyStateEl = document.getElementById("empty-state");
  const noResultsStateEl = document.getElementById("no-results-state");
  const noResultsTextEl = document.getElementById("no-results-text");
  const toastEl = document.getElementById("toast");
  const toastMessageEl = document.getElementById("toast-message");
  const toastUndoBtn = document.getElementById("toast-undo-btn");

  // App State
  let dreams = loadDreams();
  let lastDeleted = null; // { dream, index }
  let toastTimeoutId = null;

  // Initialize UI
  createStars(42);
  updateCharCount();
  renderDreams();

  // Event Listeners
  dreamForm.addEventListener("submit", handleSaveDream);
  titleInput.addEventListener("input", hideFormError);
  descriptionInput.addEventListener("input", () => {
    hideFormError();
    updateCharCount();
  });

  // Allow Ctrl+Enter / Cmd+Enter inside textarea to quickly save a dream
  descriptionInput.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      dreamForm.requestSubmit();
    }
  });

  searchInput.addEventListener("input", handleSearch);
  clearSearchBtn.addEventListener("click", clearSearch);
  resetSearchBtn.addEventListener("click", clearSearch);
  toastUndoBtn.addEventListener("click", handleUndoDelete);

  /**
   * Load dreams safely from localStorage.
   */
  function loadDreams() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];

      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];

      return parsed.filter(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.title === "string" &&
          typeof item.description === "string" &&
          typeof item.createdAt === "string"
      );
    } catch {
      return [];
    }
  }

  /**
   * Save dreams array to localStorage.
   */
  function persistDreams() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(dreams));
      return true;
    } catch {
      showToast("Could not save to browser storage. Please check available space.");
      return false;
    }
  }

  /**
   * Generate a unique dream ID without external dependencies.
   */
  function generateId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `dream-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  /**
   * Handle saving a new dream from the form.
   */
  function handleSaveDream(event) {
    event.preventDefault();

    const title = titleInput.value.trim();
    const description = descriptionInput.value.trim();

    if (!title) {
      showFormError("Please give your dream a title before saving.");
      titleInput.focus();
      return;
    }

    if (!description) {
      showFormError("Please write a short description of your dream.");
      descriptionInput.focus();
      return;
    }

    hideFormError();

    const newDream = {
      id: generateId(),
      title,
      description,
      createdAt: new Date().toISOString(),
    };

    dreams.unshift(newDream);
    const saved = persistDreams();

    if (!saved) {
      dreams.shift();
      return;
    }

    dreamForm.reset();
    updateCharCount();

    // Clear active search so the newly saved dream is immediately visible
    if (searchInput.value.trim() !== "") {
      searchInput.value = "";
      clearSearchBtn.hidden = true;
    }

    lastDeleted = null;
    renderDreams(newDream.id);
    showToast("Dream saved to your journal.");
    titleInput.focus();
  }

  /**
   * Handle search input changes.
   */
  function handleSearch() {
    clearSearchBtn.hidden = searchInput.value.length === 0;
    renderDreams();
  }

  /**
   * Reset search bar and show all dreams.
   */
  function clearSearch() {
    searchInput.value = "";
    clearSearchBtn.hidden = true;
    renderDreams();
    searchInput.focus();
  }

  /**
   * Animate and delete a dream entry by ID.
   */
  function deleteDream(id, cardEl) {
    const index = dreams.findIndex((dream) => dream.id === id);
    if (index === -1) return;

    const removeEntry = () => {
      const currentIndex = dreams.findIndex((dream) => dream.id === id);
      if (currentIndex === -1) return;

      const [removed] = dreams.splice(currentIndex, 1);
      lastDeleted = { dream: removed, index: currentIndex };
      persistDreams();
      renderDreams();
      showToast(`Deleted "${truncateText(removed.title, 28)}".`, true);
    };

    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (cardEl && !prefersReducedMotion) {
      cardEl.classList.add("is-removing");
      setTimeout(removeEntry, REMOVE_ANIMATION_MS);
    } else {
      removeEntry();
    }
  }

  /**
   * Restore the most recently deleted dream.
   */
  function handleUndoDelete() {
    if (!lastDeleted) return;

    const { dream, index } = lastDeleted;
    lastDeleted = null;

    const insertAt = Math.min(index, dreams.length);
    dreams.splice(insertAt, 0, dream);
    persistDreams();
    renderDreams(dream.id);
    showToast("Dream restored.");
  }

  /**
   * Render saved dreams filtered by the current search query.
   */
  function renderDreams(highlightId = null) {
    const query = searchInput.value.trim().toLowerCase();

    const filteredDreams = query
      ? dreams.filter(
          (dream) =>
            dream.title.toLowerCase().includes(query) ||
            dream.description.toLowerCase().includes(query)
        )
      : dreams;

    updateDreamCount(dreams.length, filteredDreams.length, query.length > 0);
    dreamsListEl.textContent = "";

    // No dreams saved at all
    if (dreams.length === 0) {
      emptyStateEl.hidden = false;
      noResultsStateEl.hidden = true;
      return;
    }

    // Dreams exist, but search found no matches
    if (filteredDreams.length === 0) {
      emptyStateEl.hidden = true;
      noResultsStateEl.hidden = false;
      noResultsTextEl.textContent = `No saved dreams matched "${searchInput.value.trim()}". Try another keyword.`;
      return;
    }

    emptyStateEl.hidden = true;
    noResultsStateEl.hidden = true;

    const fragment = document.createDocumentFragment();
    for (const dream of filteredDreams) {
      const card = buildDreamCard(dream, dream.id === highlightId);
      fragment.appendChild(card);
    }

    dreamsListEl.appendChild(fragment);
  }

  /**
   * Build a single accessible dream card element using safe DOM APIs.
   */
  function buildDreamCard(dream, isNew) {
    const article = document.createElement("article");
    article.className = isNew ? "dream-card is-new" : "dream-card";
    article.dataset.dreamId = dream.id;

    const header = document.createElement("div");
    header.className = "dream-card-header";

    const meta = document.createElement("div");
    meta.className = "dream-meta";

    const heading = document.createElement("h3");
    heading.className = "dream-title";
    heading.textContent = dream.title;

    const dateEl = document.createElement("time");
    dateEl.className = "dream-date";
    dateEl.dateTime = dream.createdAt;
    dateEl.appendChild(createClockIcon());
    dateEl.appendChild(document.createTextNode(formatDate(dream.createdAt)));

    meta.appendChild(heading);
    meta.appendChild(dateEl);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn-delete";
    deleteBtn.setAttribute("aria-label", `Delete dream: ${dream.title}`);
    deleteBtn.appendChild(createTrashIcon());
    deleteBtn.appendChild(document.createTextNode("Delete"));
    deleteBtn.addEventListener("click", () => deleteDream(dream.id, article));

    header.appendChild(meta);
    header.appendChild(deleteBtn);

    const descriptionEl = document.createElement("p");
    descriptionEl.className = "dream-description";
    descriptionEl.textContent = dream.description;

    article.appendChild(header);
    article.appendChild(descriptionEl);

    return article;
  }

  /**
   * Update the count badge next to My Dream Journal.
   */
  function updateDreamCount(totalCount, visibleCount, isSearching) {
    const label = totalCount === 1 ? "dream" : "dreams";
    if (isSearching) {
      dreamCountEl.textContent = `${visibleCount} of ${totalCount} ${label}`;
    } else {
      dreamCountEl.textContent = `${totalCount} ${label}`;
    }
  }

  /**
   * Update character count for the dream description textarea.
   */
  function updateCharCount() {
    const count = descriptionInput.value.length;
    charCountEl.textContent = `${count} ${count === 1 ? "character" : "characters"}`;
  }

  /**
   * Show or hide inline validation feedback.
   */
  function showFormError(message) {
    formErrorEl.textContent = message;
    formErrorEl.hidden = false;
  }

  function hideFormError() {
    if (!formErrorEl.hidden) {
      formErrorEl.hidden = true;
      formErrorEl.textContent = "";
    }
  }

  /**
   * Display a temporary toast message with an optional Undo button.
   */
  function showToast(message, canUndo = false) {
    if (toastTimeoutId) {
      clearTimeout(toastTimeoutId);
    }

    toastMessageEl.textContent = message;
    toastUndoBtn.hidden = !canUndo;
    toastEl.hidden = false;

    // Restart animation when triggered consecutively
    toastEl.style.animation = "none";
    void toastEl.offsetWidth;
    toastEl.style.animation = "";

    toastTimeoutId = setTimeout(() => {
      toastEl.hidden = true;
      toastUndoBtn.hidden = true;
    }, canUndo ? TOAST_DURATION_MS + 1400 : TOAST_DURATION_MS);
  }

  /**
   * Format an ISO timestamp into a readable local date and time.
   */
  function formatDate(isoString) {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return "Saved dream";
    }

    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }

  /**
   * Truncate long titles cleanly for toast feedback.
   */
  function truncateText(text, maxLength) {
    if (text.length <= maxLength) return text;
    return `${text.slice(0, maxLength - 1)}…`;
  }

  /**
   * Generate subtle decorative twinkling stars across the background.
   */
  function createStars(count) {
    if (!starsContainer) return;

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const star = document.createElement("span");
      star.className = "star";

      const size = (Math.random() * 2.2 + 1).toFixed(2);
      star.style.width = `${size}px`;
      star.style.height = `${size}px`;
      star.style.left = `${(Math.random() * 100).toFixed(2)}%`;
      star.style.top = `${(Math.random() * 100).toFixed(2)}%`;
      star.style.setProperty("--twinkle-duration", `${(Math.random() * 3.5 + 2.8).toFixed(2)}s`);
      star.style.setProperty("--twinkle-delay", `${(Math.random() * 4).toFixed(2)}s`);

      fragment.appendChild(star);
    }

    starsContainer.appendChild(fragment);
  }

  /**
   * Inline SVG helpers (zero external dependencies).
   */
  function createSvgElement(tag, attrs = {}) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) {
      el.setAttribute(key, value);
    }
    return el;
  }

  function createClockIcon() {
    const svg = createSvgElement("svg", {
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    });
    svg.appendChild(createSvgElement("circle", { cx: "12", cy: "12", r: "10" }));
    svg.appendChild(createSvgElement("polyline", { points: "12 6 12 12 16 14" }));
    return svg;
  }

  function createTrashIcon() {
    const svg = createSvgElement("svg", {
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    });
    svg.appendChild(createSvgElement("polyline", { points: "3 6 5 6 21 6" }));
    svg.appendChild(createSvgElement("path", { d: "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" }));
    svg.appendChild(createSvgElement("path", { d: "M10 11v6M14 11v6" }));
    svg.appendChild(createSvgElement("path", { d: "M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" }));
    return svg;
  }
})();
