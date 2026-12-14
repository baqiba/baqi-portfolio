const videos = [
  {
    title: "Slightly Windy Indoors",
    playerUrl: "https://player.vimeo.com/video/1255167361?autoplay=1",
    thumbnail: "https://i.vimeocdn.com/video/2237193327-f2b09d786164110390ecd549b0c118918da85920560b73370622e839c1992700-d_1280x720?region=us"
  },
  ["And The Winner Is | 众生", "bvid=BV1Zb421B76p"],
  ["莎头 | 我会等 | 一切如愿", "bvid=BV1Qb421b7C9"],
  ["INTP听说博士生没有暑假后的碎碎念", "bvid=BV1cP411r7wg"],
  ["伦敦 雨天 窗外", "bvid=BV1AV4y1h7ZW"],
  ["南欧度假-猴子代表我的心", "bvid=BV1ta4y1u7XA"],
  ["INTP眼中的当代群像：我们何尝不是谁的AI", "bvid=BV1VL411e7Hh"],
  ["论文没写完但是很无聊：搞了个程序看看哪首歌能把魔方拼完", "bvid=BV1d84y1M7K3"],
  ["周五晚上天线宝宝和二手玫瑰哪一个更能解忧？", "bvid=BV1V24y177pn"],
  ["INTP躺着的时候都在想什么", "bvid=BV1Fv4y157ZP"],
  ["INTP摆烂", "bvid=BV1mY4y197oM"],
  ["INTP睡醒之后：一切都疯批得很和谐", "bvid=BV1xX4y1S78Y"],
  ["INTP在读博士写论文的状态", "bvid=BV1784y1N74C"],
  ["当一个INTP想做一个视频", "bvid=BV1Sx4y1K7nm"],
  ["聊天记录中的分享 — 异地，日落", "bvid=BV1f54y1d7aB"],
  ["威海秋季海边旅行_现场乱放素材版", "bvid=BV1vb4y1h7vF"],
  ["时代在召唤", "bvid=BV1gp4y1S7Wn"],
  ["法语歌 《我爱你，也不爱你》 自制MV", "aid=242750758"]
];

const list = document.querySelector("#audio-visual-list");

videos.forEach((video, index) => {
  const isVimeo = !Array.isArray(video);
  const title = isVimeo ? video.title : video[0];
  const id = isVimeo ? null : video[1];
  const item = document.createElement("section");
  item.className = "experiment-video";
  const playerUrl = isVimeo ? video.playerUrl : `https://player.bilibili.com/player.html?${id}&page=1&high_quality=1&danmaku=0&autoplay=1`;
  const thumbnail = isVimeo ? video.thumbnail : `../assets/images/audio-visual/${String(index).padStart(2, "0")}.jpg`;
  item.innerHTML = `<h2>${title}</h2><div class="experiment-player" data-title="${title}" data-src="${playerUrl}"><img src="${thumbnail}" alt="${title} video cover" loading="lazy"><button type="button" aria-label="Play ${title}"><span class="play-symbol">▶</span><span>Play video</span></button></div>`;
  list.appendChild(item);
});

list.addEventListener("click", event => {
  const button = event.target.closest(".experiment-player button");
  if (!button) return;
  const player = button.closest(".experiment-player");
  const iframe = document.createElement("iframe");
  iframe.src = player.dataset.src;
  iframe.allowFullscreen = true;
  iframe.allow = "autoplay; fullscreen; picture-in-picture";
  iframe.title = player.dataset.title;
  player.replaceChildren(iframe);
});
