// Replaced automatically by GitHub Actions using secrets.NEON_DATABASE_URL
const NEON_DATABASE_URL = "__NEON_DATABASE_URL__";

let videos = [];
let activeVideo = null;
let selectedCategory = "All";

// Fallback data when running locally before GitHub Actions injection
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
  },
  {
    id: 2,
    title: "Midnight Synthwave — 24/7 Coding Radio",
    channel_name: "NeonWave Beats",
    thumbnail_url: "https://unsplash.com",
    video_url: "https://googleapis.com",
    views: 91500,
    likes: 6300,
    category: "Music"
  }
];
const demoComments = { 1: [{ author: "DevUser", content: "Clean Neon setup!" }] };

// Parse Neon Postgres connection string for SQL-over-HTTP
function getNeonConfig() {
  if (!NEON_DATABASE_URL.startsWith("postgres")) return null;
  try {
    const parsed = new URL(NEON_DATABASE_URL);
    return {
      endpoint: `https://${parsed.hostname}/sql`,
      connectionString: NEON_DATABASE_URL
    };
  } catch {
    return null;
  }
}

const neonConfig = getNeonConfig();

// Execute parameterized SQL query on Neon
async function queryNeon(query, params = []) {
  const response = await fetch(neonConfig.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Neon-Connection-String": neonConfig.connectionString
    },
    body: JSON.stringify({ query, params })
  });

  if (!response.ok) {
    throw new Error(`Neon SQL HTTP Error: ${response.status}`);
  }
  const data = await response.json();
  return data.rows || [];
}

// Initialize & Load Feed
async function initApp() {
  const badge = document.getElementById("dbStatus");
  if (neonConfig) {
    try {
      videos = await queryNeon("SELECT * FROM videos ORDER BY created_at DESC");
      badge.textContent = "● Neon Live";
      badge.classList.add("live");
    } catch (err) {
      console.error(err);
      videos = [...demoVideos];
      badge.textContent = "Demo Mode";
    }
  } else {
    videos = [...demoVideos];
    badge.textContent = "Local Preview";
  }
  renderFeed();
}

// Render Video Cards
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

// Open Player Modal
async function openPlayer(video) {
  activeVideo = { ...video, views: Number(video.views) + 1 };

  document.getElementById("videoPlayer").src = activeVideo.video_url;
  document.getElementById("playerTitle").textContent = activeVideo.title;
  document.getElementById("playerChannel").textContent = activeVideo.channel_name;
  document.getElementById("playerViews").textContent = `${activeVideo.views.toLocaleString()} views`;
  document.getElementById("playerLikes").textContent = activeVideo.likes;
  document.getElementById("playerModal").classList.remove("hidden");

  if (neonConfig) {
    await queryNeon("UPDATE videos SET views = views + 1 WHERE id = $1", [video.id]);
  } else {
    const target = videos.find((v) => v.id === video.id);
    if (target) target.views = activeVideo.views;
  }

  loadComments(video.id);
}

// Fetch & Display Comments
async function loadComments(videoId) {
  const listEl = document.getElementById("commentList");
  listEl.innerHTML = "";
  let rows = [];

  if (neonConfig) {
    rows = await queryNeon(
      "SELECT author, content FROM comments WHERE video_id = $1 ORDER BY created_at DESC",
      [videoId]
    );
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

// Like Button
document.getElementById("likeBtn").addEventListener("click", async () => {
  if (!activeVideo) return;
  activeVideo.likes = Number(activeVideo.likes) + 1;
  document.getElementById("playerLikes").textContent = activeVideo.likes;

  if (neonConfig) {
    await queryNeon("UPDATE videos SET likes = likes + 1 WHERE id = $1", [activeVideo.id]);
  } else {
    const target = videos.find((v) => v.id === activeVideo.id);
    if (target) target.likes = activeVideo.likes;
  }
});

// Share Button
document.getElementById("shareBtn").addEventListener("click", () => {
  navigator.clipboard.writeText(window.location.href);
  alert("Link copied to clipboard!");
});

// Post Comment
document.getElementById("commentForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeVideo) return;

  const author = document.getElementById("commentAuthor").value.trim();
  const content = document.getElementById("commentInput").value.trim();

  if (neonConfig) {
    await queryNeon(
      "INSERT INTO comments (video_id, author, content) VALUES ($1, $2, $3)",
      [activeVideo.id, author, content]
    );
  } else {
    if (!demoComments[activeVideo.id]) demoComments[activeVideo.id] = [];
    demoComments[activeVideo.id].unshift({ author, content });
  }

  document.getElementById("commentInput").value = "";
  loadComments(activeVideo.id);
});

// Upload Video
document.getElementById("uploadForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const title = document.getElementById("upTitle").value.trim();
  const channel = document.getElementById("upChannel").value.trim();
  const category = document.getElementById("upCategory").value;
  const thumb = document.getElementById("upThumb").value.trim();
  const videoUrl = document.getElementById("upVideo").value.trim();

  if (neonConfig) {
    await queryNeon(
      "INSERT INTO videos (title, channel_name, category, thumbnail_url, video_url) VALUES ($1, $2, $3, $4, $5)",
      [title, channel, category, thumb, videoUrl]
    );
    videos = await queryNeon("SELECT * FROM videos ORDER BY created_at DESC");
  } else {
    videos.unshift({
      id: Date.now(),
      title,
      channel_name: channel,
      category,
      thumbnail_url: thumb,
      video_url: videoUrl,
      views: 0,
      likes: 0
    });
  }

  e.target.reset();
  document.getElementById("uploadModal").classList.add("hidden");
  renderFeed();
});

// Modal & Navigation Controls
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
