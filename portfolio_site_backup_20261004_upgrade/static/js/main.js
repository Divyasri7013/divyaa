(() => {
  const modal = document.getElementById("profile-modal");
  const modalTitle = document.getElementById("modal-title");
  const modalBody = document.getElementById("modal-body");
  const modalFooter = document.getElementById("modal-footer");
  const modalDots = document.getElementById("modal-dots");
  const closeButton = modal.querySelector("[data-close]");
  const sectionKeys = ["education", "skills", "projects", "internships", "certifications", "achievements", "activities", "goal", "resume", "contact"];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let previousFocus = null;
  let activeSection = -1;
  let pendingCarouselOpener = null;
  let pdfLibraryPromise = null;
  let pdfDocumentPromise = null;
  let pdfZoom = 1;
  let pdfRenderToken = 0;
  let resizeTimer = 0;

  function animateCount(element, target, suffix = "") {
    const end = Number(target) || 0;
    if (reducedMotion) {
      element.textContent = `${end}${suffix}`;
      return;
    }
    const start = performance.now();
    const duration = 850;
    function frame(now) {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      element.textContent = `${Math.round(end * eased)}${suffix}`;
      if (progress < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function drawDonut(root) {
    const chips = [...root.querySelectorAll("[data-tech-chip][data-percent]")];
    const group = root.querySelector("[data-donut-segments]");
    if (!group || !chips.length) return;
    const circumference = 2 * Math.PI * 40;
    const palette = ["#0a88a6", "#cf8b55", "#40bde0", "#066f89", "#82cbd8", "#d9a477"];
    let offset = 0;
    const circles = chips.map((chip, index) => {
      const length = circumference * Number(chip.dataset.percent) / 100;
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("class", "donut-segment");
      circle.setAttribute("cx", "50");
      circle.setAttribute("cy", "50");
      circle.setAttribute("r", "40");
      circle.setAttribute("stroke", palette[index % palette.length]);
      circle.setAttribute("stroke-dasharray", `${length} ${circumference - length}`);
      circle.setAttribute("stroke-dashoffset", String(-offset));
      circle.dataset.index = String(index);
      offset += length;
      group.append(circle);
      return circle;
    });
    function select(index) {
      const chip = chips[index];
      circles.forEach((circle, circleIndex) => circle.classList.toggle("is-highlight", circleIndex === index));
      chips.forEach((item, chipIndex) => item.classList.toggle("is-active", chipIndex === index));
      const value = root.querySelector("[data-donut-value]");
      const name = root.querySelector("[data-donut-name]");
      const note = root.querySelector("[data-tech-note]");
      animateCount(value, chip.dataset.percent, "%");
      name.textContent = chip.dataset.name;
      note.textContent = chip.dataset.note;
    }
    chips.forEach((chip, index) => {
      chip.addEventListener("pointerenter", () => select(index));
      chip.addEventListener("focus", () => select(index));
    });
    root.querySelector("[data-donut-value]").textContent = "100%";
  }

  function setupModalContent(key) {
    modalBody.querySelectorAll(".skill-track span[data-level]").forEach((bar, index) => {
      window.setTimeout(() => { bar.style.transform = `scaleX(${Number(bar.dataset.level) / 100})`; }, 90 + index * 35);
    });
    modalBody.querySelectorAll("[data-donut-segments]").forEach((group) => drawDonut(group.closest(".tech-usage")));
    modalBody.querySelectorAll("[data-skill-card]").forEach((card) => {
      const toggle = card.querySelector(".skill-card-toggle");
      toggle.addEventListener("click", () => {
        const expanded = card.classList.toggle("is-expanded");
        toggle.setAttribute("aria-expanded", String(expanded));
        if (expanded) animateCount(card.querySelector("[data-count-target]"), card.querySelector("[data-count-target]").dataset.countTarget, "%");
      });
    });
    modalBody.querySelectorAll("[data-skill-filter]").forEach((filter) => {
      filter.addEventListener("click", () => {
        modalBody.querySelectorAll("[data-skill-filter]").forEach((item) => item.classList.toggle("is-active", item === filter));
        modalBody.querySelectorAll("[data-skill-card]").forEach((card) => {
          card.hidden = filter.dataset.skillFilter !== "all" && card.dataset.category !== filter.dataset.skillFilter;
        });
      });
    });
    modalBody.querySelectorAll(":scope > *, .timeline-item, .project-card, .skill-card, .info-tile, .certificate-card, .achievement-card").forEach((item, index) => {
      item.style.setProperty("--enter-delay", `${Math.min(index * 45, 360)}ms`);
      item.classList.add("modal-enter");
    });
    if (key === "achievements" && !reducedMotion) burstConfetti();
    if (key === "resume") setupResumeViewer();
  }

  function cloneTemplate(id) {
    const template = document.getElementById(id);
    return template ? template.content.cloneNode(true) : null;
  }

  function prepareEnhancedPage() {
    const heroActions = document.querySelector(".hero-actions");
    const resumeHero = cloneTemplate("resume-hero-control");
    if (heroActions && resumeHero) heroActions.append(resumeHero);

    const nav = document.querySelector(".main-nav");
    const resumeNav = cloneTemplate("resume-nav-control");
    const contactNav = nav?.querySelector('[data-open="contact"]');
    if (nav && resumeNav && contactNav) nav.insertBefore(resumeNav, contactNav);

    const profileGrid = document.querySelector(".profile-grid");
    const resumeBanner = cloneTemplate("resume-banner-control");
    if (profileGrid && resumeBanner) profileGrid.after(resumeBanner);

    const quickLinks = [...document.querySelectorAll(".footer-column")].find((column) => column.querySelector("h3")?.textContent.trim().toLowerCase() === "quick links");
    const resumeFooter = cloneTemplate("resume-footer-control");
    if (quickLinks && resumeFooter) quickLinks.append(resumeFooter);

    const liveProjects = document.querySelector(".footer-projects");
    const liveProjectLinks = cloneTemplate("project-footer-links");
    if (liveProjects && liveProjectLinks) {
      const heading = liveProjects.querySelector("h3");
      liveProjects.replaceChildren(heading, liveProjectLinks);
    }

    const track = document.querySelector(".featured-track");
    const projectTemplate = document.getElementById("tpl-projects-enhanced");
    if (!track || !projectTemplate) return;
    const projectCards = [...projectTemplate.content.querySelectorAll(".project-card")];
    if (!projectCards.length) return;
    track.replaceChildren(...projectCards.map((source) => {
      source.dataset.projectId = source.querySelector('.project-links [data-open]')?.dataset.open.replace("project-detail-", "") || "";
      const projectName = source.querySelector(".project-content h3")?.textContent.trim() || "";
      source.querySelectorAll(".project-links a").forEach((link) => {
        link.replaceChildren(document.createTextNode(projectName));
        const arrow = source.querySelector(".project-content h3 .external-arrow")?.cloneNode(true);
        if (arrow) link.append(arrow);
        link.setAttribute("aria-label", `Open ${projectName} live site (opens in a new tab)`);
      });
      const card = document.createElement("article");
      card.className = "featured-card";
      card.dataset.projectId = source.dataset.projectId;
      const sourceCover = source.querySelector(".project-live-cover");
      if (sourceCover) {
        const cover = sourceCover.cloneNode(true);
        cover.className = `featured-cover${cover.classList.contains("project-live-cover") ? " project-live-cover" : ""}`;
        const visual = cover.querySelector(".project-visual");
        if (visual) visual.classList.replace("project-visual", "featured-cover-inner");
        card.append(cover);
      }
      const meta = document.createElement("span");
      meta.className = "featured-meta";
      const date = document.createElement("small");
      date.textContent = source.querySelector(".year-pill")?.textContent.trim() || "";
      meta.append(date);
      const title = source.querySelector(".project-content h3 a, .project-content h3 button");
      if (title) {
        const titleLink = title.cloneNode(true);
        titleLink.classList.add("featured-title");
        meta.append(titleLink);
      }
      const tagline = document.createElement("span");
      tagline.textContent = source.querySelector(".project-content > p")?.textContent.trim() || "";
      meta.append(tagline);
      const details = document.createElement("button");
      details.className = "button button-outline featured-details";
      details.type = "button";
      details.dataset.open = `project-detail-${source.dataset.projectId}`;
      details.textContent = "Details";
      meta.append(details);
      card.append(meta);
      return card;
    }));

    const projectMap = document.getElementById("internship-project-map")?.content.querySelectorAll("[data-project-title]") || [];
    document.querySelectorAll('template[id^="tpl-project-detail-enhanced-"]').forEach((template) => {
      template.content.querySelectorAll(".detail-browser > a").forEach((link) => {
        const title = template.dataset.title || "";
        link.replaceChildren(document.createTextNode(title));
        const arrow = template.content.querySelector(".detail-title h3 .external-arrow")?.cloneNode(true);
        if (arrow) link.append(arrow);
        link.setAttribute("aria-label", `Open ${title} live site (opens in a new tab)`);
      });
    });

    const experienceTemplate = document.getElementById("tpl-internships-enhanced");
    experienceTemplate?.content.querySelectorAll(".experience-content > p, .experience-content .feature-list li").forEach((description) => {
      const original = description.textContent;
      const fragment = document.createDocumentFragment();
      let remaining = original;
      let changed = false;
      projectMap.forEach((project) => {
        const title = project.dataset.projectTitle;
        if (!title || !remaining.includes(title)) return;
        const parts = remaining.split(title);
        parts.slice(0, -1).forEach((part) => {
          fragment.append(document.createTextNode(part));
          if (project.dataset.projectUrl) {
            const link = document.createElement("a");
            link.href = project.dataset.projectUrl;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.title = "Open live project";
            link.setAttribute("aria-label", `Open ${title} live site (opens in a new tab)`);
            link.className = "live-project-link";
            link.append(document.createTextNode(title));
            fragment.append(link);
          } else fragment.append(document.createTextNode(title));
          changed = true;
        });
        remaining = parts[parts.length - 1];
      });
      if (changed) {
        fragment.append(document.createTextNode(remaining));
        description.replaceChildren(fragment);
      }
    });
  }

  function loadPdfLibrary() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!pdfLibraryPromise) {
      pdfLibraryPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
        script.onload = () => {
          if (!window.pdfjsLib) return reject(new Error("PDF.js did not initialize."));
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
          resolve(window.pdfjsLib);
        };
        script.onerror = () => reject(new Error("PDF.js could not be loaded."));
        document.head.append(script);
      });
    }
    return pdfLibraryPromise;
  }

  function showResumeFallback(viewer, url, error) {
    viewer.replaceChildren();
    const fallback = document.createElement("div");
    fallback.className = "resume-fallback";
    const frame = document.createElement("iframe");
    frame.src = url;
    frame.title = "Resume PDF fallback viewer";
    frame.loading = "lazy";
    frame.className = "resume-fallback-frame";
    const card = document.createElement("div");
    card.className = "resume-fallback-card";
    card.hidden = true;
    card.innerHTML = "<strong>Having trouble viewing the resume?</strong><span>Open it in a new tab or download a copy.</span>";
    const actions = document.createElement("div");
    actions.className = "resume-fallback-actions";
    const open = document.createElement("a");
    open.className = "button button-outline";
    open.href = url;
    open.target = "_blank";
    open.rel = "noopener noreferrer";
    open.textContent = "Open resume";
    const download = document.createElement("a");
    download.className = "button button-primary";
    download.href = url;
    download.download = "Divyasri_Pilla_Resume.pdf";
    download.textContent = "Download";
    actions.append(open, download);
    card.append(actions);
    fallback.append(frame, card);
    viewer.append(fallback);
    const revealFallback = () => { frame.hidden = true; card.hidden = false; };
    frame.addEventListener("error", revealFallback, { once: true });
    const fallbackTimer = window.setTimeout(revealFallback, error ? 8000 : 12000);
    frame.addEventListener("load", () => window.clearTimeout(fallbackTimer), { once: true });
  }

  async function renderPdfPages(viewer, pdf) {
    const token = ++pdfRenderToken;
    const width = viewer.clientWidth;
    if (!width) return;
    const pages = [];
    const pixelRatio = window.devicePixelRatio || 1;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      if (token !== pdfRenderToken || !viewer.isConnected) return;
      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(1, (width - 24) / baseViewport.width) * pdfZoom });
      const wrapper = document.createElement("div");
      wrapper.className = "pdf-page";
      wrapper.style.width = `${viewport.width}px`;
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * pixelRatio);
      canvas.height = Math.floor(viewport.height * pixelRatio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      wrapper.append(canvas);
      pages.push(wrapper);
      await page.render({
        canvasContext: canvas.getContext("2d"),
        viewport,
        transform: pixelRatio === 1 ? null : [pixelRatio, 0, 0, pixelRatio, 0, 0],
      }).promise;
    }
    if (token !== pdfRenderToken || !viewer.isConnected) return;
    viewer.replaceChildren(...pages);
  }

  async function setupResumeViewer() {
    const section = modalBody.querySelector("[data-resume-ready]");
    if (!section) return;
    const viewer = section.querySelector("[data-pdf-viewer]");
    const status = section.querySelector("[data-resume-status]");
    const zoomValue = section.querySelector("[data-resume-zoom-value]");
    const url = section.dataset.resumeUrl;
    pdfZoom = 1;
    zoomValue.value = "100%";
    try {
      const pdfjs = await loadPdfLibrary();
      if (!pdfDocumentPromise) pdfDocumentPromise = pdfjs.getDocument(url).promise;
      const pdf = await pdfDocumentPromise;
      if (!section.isConnected || activeSection !== sectionKeys.indexOf("resume")) return;
      status.remove();
      await renderPdfPages(viewer, pdf);
    } catch (error) {
      pdfDocumentPromise = null;
      showResumeFallback(viewer, url, error);
    }
  }

  prepareEnhancedPage();

  function burstConfetti() {
    const palette = ["#40bde0", "#cf8b55", "#0a88a6", "#9bd9ec"];
    for (let index = 0; index < 16; index += 1) {
      const bit = document.createElement("i");
      bit.className = "confetti-bit";
      bit.style.setProperty("--confetti-x", `${Math.random() * 100}%`);
      bit.style.setProperty("--confetti-delay", `${Math.random() * 240}ms`);
      bit.style.setProperty("--confetti-color", palette[index % palette.length]);
      modalBody.append(bit);
      window.setTimeout(() => bit.remove(), 1300);
    }
  }

  function openModal(key) {
    const detailTemplate = key.startsWith("project-detail-")
      ? document.getElementById(`tpl-project-detail-enhanced-${key.slice("project-detail-".length)}`)
      : null;
    const template = detailTemplate || document.getElementById(`tpl-${key}-enhanced`) || document.getElementById(`tpl-${key}`);
    if (!template) return;
    if (!modal.classList.contains("is-open")) previousFocus = document.activeElement;
    activeSection = sectionKeys.indexOf(key);
    modalTitle.textContent = template.dataset.title || "Portfolio";
    modalBody.replaceChildren(template.content.cloneNode(true));
    modalFooter.hidden = activeSection < 0;
    if (activeSection >= 0) {
      modalFooter.querySelector('[data-step="previous"]').dataset.open = sectionKeys[(activeSection + sectionKeys.length - 1) % sectionKeys.length];
      modalFooter.querySelector('[data-step="next"]').dataset.open = sectionKeys[(activeSection + 1) % sectionKeys.length];
      modalDots.replaceChildren(...sectionKeys.map((sectionKey, index) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = `modal-dot${index === activeSection ? " is-current" : ""}`;
        dot.dataset.open = sectionKey;
        dot.setAttribute("aria-label", `Open ${document.getElementById(`tpl-${sectionKey}`).dataset.title}`);
        if (index === activeSection) dot.setAttribute("aria-current", "step");
        return dot;
      }));
    }
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    closeButton.focus();
    setupModalContent(key);
  }

  function closeModal() {
    if (!modal.classList.contains("is-open")) return;
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    activeSection = -1;
    if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus();
  }

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const zoomControl = target.closest("[data-resume-zoom]");
    if (zoomControl) {
      pdfZoom = Math.min(2.5, Math.max(.5, pdfZoom + (zoomControl.dataset.resumeZoom === "in" ? .1 : -.1)));
      const section = zoomControl.closest("[data-resume-ready]");
      section.querySelector("[data-resume-zoom-value]").value = `${Math.round(pdfZoom * 100)}%`;
      loadPdfLibrary().then((pdfjs) => {
        if (!pdfDocumentPromise) pdfDocumentPromise = pdfjs.getDocument(section.dataset.resumeUrl).promise;
        return pdfDocumentPromise;
      }).then((pdf) => renderPdfPages(section.querySelector("[data-pdf-viewer]"), pdf)).catch((error) => {
        showResumeFallback(section.querySelector("[data-pdf-viewer]"), section.dataset.resumeUrl, error);
      });
      return;
    }
    if (target.closest("[data-resume-fullscreen]")) {
      const button = target.closest("[data-resume-fullscreen]");
      const section = button.closest("[data-resume-ready]");
      if (document.fullscreenElement === section) document.exitFullscreen?.();
      else section.requestFullscreen?.();
      return;
    }
    if (target.closest(".featured-track.is-dragging")) {
      pendingCarouselOpener = null;
      event.preventDefault();
      return;
    }
    const opener = target.closest("[data-open]") || (target.closest(".featured-track") ? pendingCarouselOpener : null);
    if (opener) {
      pendingCarouselOpener = null;
      event.preventDefault();
      openModal(opener.dataset.open);
      return;
    }
    if (target.closest("[data-close]") || target === modal) {
      closeModal();
      return;
    }
    const backTop = target.closest("[data-back-top]");
    if (backTop) window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
    if (target.closest("[data-print]")) window.print();
  });

  document.addEventListener("keydown", (event) => {
    if (!modal.classList.contains("is-open")) return;
    if (event.key === "Escape") closeModal();
    const typing = event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable='true']");
    if (!typing && activeSection >= 0 && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      openModal(sectionKeys[(activeSection + direction + sectionKeys.length) % sectionKeys.length]);
    }
    if (event.key === "Tab") {
      const focusable = [...modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])')];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (activeSection !== sectionKeys.indexOf("resume")) return;
      const section = modalBody.querySelector("[data-resume-ready]");
      if (!section) return;
      loadPdfLibrary().then((pdfjs) => {
        if (!pdfDocumentPromise) pdfDocumentPromise = pdfjs.getDocument(section.dataset.resumeUrl).promise;
        return pdfDocumentPromise;
      }).then((pdf) => renderPdfPages(section.querySelector("[data-pdf-viewer]"), pdf)).catch((error) => {
        showResumeFallback(section.querySelector("[data-pdf-viewer]"), section.dataset.resumeUrl, error);
      });
    }, 160);
  }, { passive: true });

  document.addEventListener("fullscreenchange", () => {
    const button = modalBody.querySelector("[data-resume-fullscreen]");
    if (!button) return;
    const isFullscreen = document.fullscreenElement === modalBody.querySelector("[data-resume-ready]");
    button.setAttribute("aria-pressed", String(isFullscreen));
    button.textContent = isFullscreen ? "Exit fullscreen" : "Fullscreen";
  });

  document.addEventListener("submit", async (event) => {
    const form = event.target.closest(".contact-form");
    if (!form) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    const button = form.querySelector(".form-submit");
    const feedback = form.querySelector(".form-feedback");
    button.disabled = true;
    button.classList.add("is-loading");
    feedback.textContent = "Sending your message…";
    feedback.classList.remove("is-error");
    try {
      const response = await fetch(form.action, { method: "POST", body: new FormData(form), headers: { "X-Requested-With": "XMLHttpRequest" } });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.message || "Please try again in a moment.");
      form.classList.add("form-success");
      form.reset();
      feedback.textContent = result.message;
    } catch (error) {
      feedback.textContent = error.message || "Your message could not be sent. Please try again.";
      feedback.classList.add("is-error");
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
    }
  });

  const rolesElement = document.getElementById("typed-role");
  if (rolesElement) {
    const roles = rolesElement.dataset.roles.split("|").filter(Boolean);
    if (reducedMotion || !roles.length) rolesElement.textContent = roles[0] || "Full Stack Developer";
    else {
      let roleIndex = 0;
      let characterIndex = 0;
      let deleting = false;
      const type = () => {
        const role = roles[roleIndex];
        characterIndex += deleting ? -1 : 1;
        rolesElement.textContent = role.slice(0, characterIndex);
        let delay = deleting ? 36 : 72;
        if (!deleting && characterIndex === role.length) { deleting = true; delay = 1500; }
        else if (deleting && characterIndex === 0) { deleting = false; roleIndex = (roleIndex + 1) % roles.length; delay = 250; }
        window.setTimeout(type, delay);
      };
      window.setTimeout(type, 400);
    }
  }

  const progress = document.querySelector(".page-progress span");
  function updateProgress() {
    const range = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = `scaleX(${range > 0 ? window.scrollY / range : 0})`;
  }
  window.addEventListener("scroll", updateProgress, { passive: true });
  updateProgress();
  const revealObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (entry.isIntersecting) { entry.target.classList.add("is-visible"); revealObserver.unobserve(entry.target); }
  }), { threshold: .13 });
  document.querySelectorAll(".featured-section,.explore-section,.profile-card").forEach((element, index) => {
    element.classList.add("page-reveal");
    element.style.transitionDelay = `${Math.min(index % 9, 8) * 45}ms`;
    revealObserver.observe(element);
  });
  const countObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (entry.isIntersecting) { animateCount(entry.target, entry.target.dataset.count); countObserver.unobserve(entry.target); }
  }), { threshold: .65 });
  document.querySelectorAll("[data-count]").forEach((element) => countObserver.observe(element));

  if (window.matchMedia("(hover:hover) and (pointer:fine)").matches) {
    const glow = document.querySelector(".cursor-glow");
    document.body.classList.add("has-glow");
    window.addEventListener("pointermove", (event) => {
      glow.style.left = `${event.clientX}px`;
      glow.style.top = `${event.clientY}px`;
    }, { passive: true });
    document.querySelectorAll("[data-tilt]").forEach((card) => {
      card.addEventListener("pointermove", (event) => {
        const bounds = card.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width - .5;
        const y = (event.clientY - bounds.top) / bounds.height - .5;
        card.style.transform = `perspective(850px) rotateX(${-y * 4}deg) rotateY(${x * 4}deg) translateY(-2px)`;
      });
      card.addEventListener("pointerleave", () => { card.style.transform = ""; });
    });
    document.querySelectorAll(".magnetic").forEach((button) => {
      button.addEventListener("pointermove", (event) => {
        const bounds = button.getBoundingClientRect();
        button.style.translate = `${(event.clientX - bounds.left - bounds.width / 2) * .08}px ${(event.clientY - bounds.top - bounds.height / 2) * .12}px`;
      });
      button.addEventListener("pointerleave", () => { button.style.translate = ""; });
    });
  }

  document.querySelectorAll(".featured-track").forEach((track) => {
    let startX = 0;
    let scrollStart = 0;
    track.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      startX = event.clientX;
      scrollStart = track.scrollLeft;
      pendingCarouselOpener = event.target instanceof Element ? event.target.closest("[data-open]") : null;
    });
    track.addEventListener("pointermove", (event) => {
      if (!event.buttons && event.pointerType === "mouse") return;
      const delta = event.clientX - startX;
      if (Math.abs(delta) > 4) track.classList.add("is-dragging");
      track.scrollLeft = scrollStart - delta;
    });
    track.addEventListener("pointerup", (event) => {
      window.setTimeout(() => track.classList.remove("is-dragging"), 0);
    });
  });

  const preloader = document.querySelector(".preloader");
  window.addEventListener("load", () => window.setTimeout(() => preloader.classList.add("is-hidden"), 450), { once: true });
  if (window.location.hash === "#contact") openModal("contact");
})();