import { neon } from "https://esm.sh";

const NEON_DATABASE_URL = "__NEON_DATABASE_URL__".trim();
const isConfigured = NEON_DATABASE_URL.startsWith("postgres");
const sql = isConfigured ? neon(NEON_DATABASE_URL) : null;

let videos = [];
let activeVideo = null;
let selectedCategory = "All";

function showErrorBanner(msg) {
  let banner = document.getElementById("errorBanner");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "errorBanner";
    banner.style.cssText = "background:#ff2e55;color:#fff;padding:12px 16px;border-radius:8px;margin-bottom:16px;font-weight:600;word-break:break-all;";
    document.querySelector(".feed-container").prepend(banner);
  }
  banner.textContent = "Neon Error: " + msg;
}

async function initApp() {
  const badge = document.getElementById("dbStatus");
  if (!sql) {
    badge.textContent = "Secret Missing";
    showErrorBanner("NEON_DATABASE_URL was not injected by GitHub Actions.");
    return;
  }

  try {
    videos = await sql`SELECT * FROM videos ORDER BY created_at DESC`;
    badge.textContent = "● Neon Live";
    badge.classList.add("live");
    renderFeed();
  } catch (err) {
    badge.textContent = "DB Error";
    showErrorBanner(err.message);
  }
}

function renderFeed(search = "") {
  const grid = document.getElementById("videoGrid");
  grid.innerHTML = "";

  let list = videos.filter((v) => {
    const matchesText =
      v.title.toLowerCase().includes(search.toLowerCase()) ||
      v.channel_name.toLowerCase().includes(search.toLowerCase());

    if (selectedCategory === "All") return matchesText;
    if (selectedCategory === "Trending") return matchesText && Number(v.views) >= 20000;
    return matchesText && v.category === selectedCategory;
  });

  if (selectedCategory === "Trending") {
    list.sort((a, b) => Number(b.views) - Number(a.views));
  }

  list.forEach((video) => {
    const card = document.createElement("article");
    card.className = "video-card";
    card.innerHTML = `
      <div class="thumb-box">
        <img src="${video.thumbnail_url}" alt="${video.title}" loading="lazy" />
        <span class="cat-tag">${video.category}</span>
      </div>
      <div class="card-details">
        <h3 class="card-title">${video.title}</h3>
        <p class="card-sub">${video.channel_name} • ${Number(video.views).toLocaleString()} views</p>
      </div>
    `;
    card.addEventListener("click", () => openPlayer(video));
    grid.appendChild(card);
  });
}

async function openPlayer(video) {
  activeVideo = { ...video, views: Number(video.views) + 1 };

  document.getElementById("videoPlayer").src = activeVideo.video_url;
  document.getElementById("playerTitle").textContent = activeVideo.title;
  document.getElementById("playerChannel").textContent = activeVideo.channel_name;
  document.getElementById("playerViews").textContent = `${activeVideo.views.toLocaleString()} views`;
  document.getElementById("playerLikes").textContent = activeVideo.likes;
  document.getElementById("playerModal").classList.remove("hidden");

  await sql`UPDATE videos SET views = views + 1 WHERE id = ${video.id}`;
  loadComments(video.id);
}

async function loadComments(videoId) {
  const listEl = document.getElementById("commentList");
  listEl.innerHTML = "";
  const rows = await sql`SELECT author, content FROM comments WHERE video_id = ${videoId} ORDER BY created_at DESC`;

  rows.forEach((c) => {
    const li = document.createElement("li");
    li.innerHTML = `<strong>${escapeHTML(c.author)}</strong><p>${escapeHTML(c.content)}</p>`;
    listEl.appendChild(li);
  });
}

function escapeHTML(str) {
  return str.replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

document.getElementById("likeBtn").addEventListener("click", async () => {
  if (!activeVideo) return;
  activeVideo.likes = Number(activeVideo.likes) + 1;
  document.getElementById("playerLikes").textContent = activeVideo.likes;
  await sql`UPDATE videos SET likes = likes + 1 WHERE id = ${activeVideo.id}`;
});

document.getElementById("shareBtn").addEventListener("click", () => {
  navigator.clipboard.writeText(window.location.href);
  alert("Link copied to clipboard!");
});

document.getElementById("commentForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeVideo) return;

  const author = document.getElementById("commentAuthor").value.trim();
  const content = document.getElementById("commentInput").value.trim();

  await sql`INSERT INTO comments (video_id, author, content) VALUES (${activeVideo.id}, ${author}, ${content})`;
  document.getElementById("commentInput").value = "";
  loadComments(activeVideo.id);
});

document.getElementById("uploadForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const title = document.getElementById("upTitle").value.trim();
  const channel = document.getElementById("upChannel").value.trim();
  const category = document.getElementById("upCategory").value;
  const thumb = document.getElementById("upThumb").value.trim();
  const videoUrl = document.getElementById("upVideo").value.trim();

  try {
    await sql`INSERT INTO videos (title, channel_name, category, thumbnail_url, video_url) VALUES (${title}, ${channel}, ${category}, ${thumb}, ${videoUrl})`;
    videos = await sql`SELECT * FROM videos ORDER BY created_at DESC`;
    e.target.reset();
    document.getElementById("uploadModal").classList.add("hidden");
    renderFeed();
  } catch (err) {
    alert("Upload failed: " + err.message);
  }
});

document.getElementById("closePlayerBtn").addEventListener("click", () => {
  const player = document.getElementById("videoPlayer");
  player.pause();
  player.src = "";
  document.getElementById("playerModal").classList.add("hidden");
  initApp();
});

document.getElementById("openUploadBtn").addEventListener("click", () => {
  document.getElementById("uploadModal").classList.remove("hidden");
});

document.getElementById("closeUploadBtn").addEventListener("click", () => {
  document.getElementById("uploadModal").classList.add("hidden");
});

document.getElementById("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  renderFeed(document.getElementById("searchInput").value);
});

document.getElementById("menuToggle").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("hidden");
});

document.querySelectorAll("[data-category]").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedCategory = btn.dataset.category;
    document.querySelectorAll("[data-category]").forEach((el) => el.classList.remove("active"));
    document.querySelectorAll(`[data-category="${selectedCategory}"]`).forEach((el) => el.classList.add("active"));
    renderFeed(document.getElementById("searchInput").value);
  });
});

initApp();
