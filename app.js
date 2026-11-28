const NEON_API_URL = "__NEON_DATA_API_URL__".replace(/\/+$/, "");
const NEON_AUTH_URL = "__NEON_AUTH_URL__".replace(/\/+$/, "");

const isConfigured = NEON_API_URL.startsWith("https://") && NEON_AUTH_URL.startsWith("https://");

let jwtToken = "";
let videos = [];
let activeVideo = null;
let selectedCategory = "All";

const demoVideos = [
  {
    id: 1,
    title: "Building EliteTube with Neon & GitHub Actions",
    channel_name: "CodeCraft Elite",
    thumbnail_url: "https://unsplash.com",
    video_url: "https://googleapis.com",
    views: 24800,
    likes: 1420,
    category: "Tech"
  }
];
const demoComments = {};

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

// Automatically get a valid JWT token from Neon Auth
async function authenticateGuest() {
  // 1. Try Better Auth Anonymous Sign-In
  let res = await fetch(`${NEON_AUTH_URL}/sign-in/anonymous`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({})
  });

  // 2. If Anonymous is off, auto-register a guest session via Email/Password
  if (!res.ok) {
    const guestId = localStorage.getItem("elitetube_guest") || `guest_${Date.now()}@elitetube.app`;
    localStorage.setItem("elitetube_guest", guestId);

    res = await fetch(`${NEON_AUTH_URL}/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: guestId,
        password: "EliteTubeGuestPassword123!",
        name: "EliteViewer"
      })
    });
  }

  // Extract JWT from header or token endpoint
  const headerJwt = res.headers.get("set-auth-jwt");
  if (headerJwt) return headerJwt;

  const data = await res.json().catch(() => ({}));
  if (data.token && data.token.includes(".")) return data.token;

  // Fetch JWT via Better Auth /token endpoint using session token
  const tokenRes = await fetch(`${NEON_AUTH_URL}/token`, {
    headers: data.token ? { Authorization: `Bearer ${data.token}` } : {},
    credentials: "include"
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (tokenData.token) return tokenData.token;

  throw new Error("Could not obtain JWT from Neon Auth. Enable Anonymous or Email sign-up in Neon Auth.");
}

async function neonRest(path, options = {}) {
  const res = await fetch(`${NEON_API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${jwtToken}`,
      "Prefer": "return=representation",
      ...(options.headers || {})
    }
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status} — ${errText}`);
  }
  return res.json();
}

async function initApp() {
  const badge = document.getElementById("dbStatus");
  if (isConfigured) {
    try {
      jwtToken = await authenticateGuest();
      videos = await neonRest("/videos?order=created_at.desc");
      badge.textContent = "● Neon Live";
      badge.classList.add("live");
    } catch (err) {
      badge.textContent = "DB Error";
      showErrorBanner(err.message);
      videos = [...demoVideos];
    }
  } else {
    videos = [...demoVideos];
    badge.textContent = "Secrets Missing";
    showErrorBanner("Check NEON_DATA_API_URL and NEON_AUTH_URL in GitHub Secrets.");
  }
  renderFeed();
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

  if (isConfigured && jwtToken) {
    await neonRest(`/videos?id=eq.${video.id}`, {
      method: "PATCH",
      body: JSON.stringify({ views: activeVideo.views })
    });
  }
  loadComments(video.id);
}

async function loadComments(videoId) {
  const listEl = document.getElementById("commentList");
  listEl.innerHTML = "";
  let rows = [];

  if (isConfigured && jwtToken) {
    rows = await neonRest(`/comments?video_id=eq.${videoId}&order=created_at.desc`);
  } else {
    rows = demoComments[videoId] || [];
  }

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

  if (isConfigured && jwtToken) {
    await neonRest(`/videos?id=eq.${activeVideo.id}`, {
      method: "PATCH",
      body: JSON.stringify({ likes: activeVideo.likes })
    });
  }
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

  if (isConfigured && jwtToken) {
    await neonRest("/comments", {
      method: "POST",
      body: JSON.stringify({ video_id: activeVideo.id, author, content })
    });
  } else {
    if (!demoComments[activeVideo.id]) demoComments[activeVideo.id] = [];
    demoComments[activeVideo.id].unshift({ author, content });
  }

  document.getElementById("commentInput").value = "";
  loadComments(activeVideo.id);
});

document.getElementById("uploadForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const payload = {
    title: document.getElementById("upTitle").value.trim(),
    channel_name: document.getElementById("upChannel").value.trim(),
    category: document.getElementById("upCategory").value,
    thumbnail_url: document.getElementById("upThumb").value.trim(),
    video_url: document.getElementById("upVideo").value.trim(),
    views: 0,
    likes: 0
  };

  try {
    if (isConfigured && jwtToken) {
      await neonRest("/videos", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      videos = await neonRest("/videos?order=created_at.desc");
    } else {
      videos.unshift({ id: Date.now(), ...payload });
    }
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
