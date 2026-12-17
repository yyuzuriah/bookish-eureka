/* Shared site interactions for Halo */
(() => {
  "use strict";

  const themeKey = "halo.theme";

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.textContent = theme === "light" ? "Dark mode" : "Light mode";
      button.setAttribute("aria-pressed", String(theme === "light"));
    });
  }

  const savedTheme = localStorage.getItem(themeKey);
  const preferredTheme = savedTheme || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  applyTheme(preferredTheme);

  document.addEventListener("click", (event) => {
    const themeButton = event.target.closest("[data-theme-toggle]");
    if (!themeButton) return;
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    localStorage.setItem(themeKey, next);
    applyTheme(next);
  });

  // Shared navigation: mobile menu and active page highlighting
  const menuButton = document.querySelector("[data-menu-button]");
  const menu = document.querySelector("[data-mobile-menu]");
  if (menuButton && menu) {
    menuButton.addEventListener("click", () => {
      const open = menu.classList.toggle("is-open");
      menuButton.setAttribute("aria-expanded", String(open));
    });
  }

  document.querySelectorAll(".nav-link").forEach((link) => {
    if (link.getAttribute("href") === location.pathname.split("/").pop()) {
      link.classList.add("is-active");
      link.setAttribute("aria-current", "page");
    }
  });

  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.getElementById(button.dataset.passwordToggle);
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.textContent = show ? "Hide" : "Show";
      button.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  });

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      const target = document.querySelector(link.hash);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  });
})();

// jQuery feature: FAQ accordion (only initializes when the section exists)
if (window.jQuery) {
  jQuery(function ($) {
    $(".faq-question").on("click", function () {
      const $button = $(this);
      const $answer = $button.next(".faq-answer");
      const expanded = $button.attr("aria-expanded") === "true";
      $button.attr("aria-expanded", String(!expanded));
      $answer.stop(true, true).slideToggle(180);
    });

    // jQuery feature: dynamic profile search
    $("#profile-search").on("input", function () {
      const term = $.trim($(this).val()).toLowerCase();
      let matches = 0;
      $(".showcase-card").each(function () {
        const text = $(this).text().toLowerCase();
        const visible = !term || text.includes(term);
        $(this).toggle(visible);
        if (visible) matches += 1;
      });
      $("#search-empty").toggle(matches === 0);
    });

    // jQuery feature: show more / show less content
    $("#show-features").on("click", function () {
      const $extra = $("#extra-features");
      const open = $(this).attr("aria-expanded") === "true";
      $(this).attr("aria-expanded", String(!open));
      $(this).text(open ? "Show more features" : "Show fewer features");
      $extra.stop(true, true).slideToggle(180);
    });
  });
}
