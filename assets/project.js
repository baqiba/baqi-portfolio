const pathParts = location.pathname.split("/").filter(Boolean);
const slug = pathParts.at(-1) === "index.html" ? pathParts.at(-2) : pathParts.at(-1);
const project = window.PROJECTS.find(item => item.slug === slug);
const root = document.querySelector("#project-root");

if (!project) {
  root.innerHTML = "<h1>Project not found</h1>";
} else {
  document.title = `${project.title} — Baqi Ba`;
  const details = (project.details || []).map(item => `<li>${item}</li>`).join("");
  const artworkTypes = (Array.isArray(project.type) ? project.type : [project.type]).join("<br>");
  const videoIds = project.videos || (project.video ? [project.video] : []);
  const videoNotes = project.videoNotes || [];
  const renderVideo = (id, title, note) => `
    <div class="video-block">
      <div class="video-frame">
        <iframe src="https://player.vimeo.com/video/${id}?title=0&byline=0&portrait=0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${title}"></iframe>
      </div>
      ${note ? `<p class="video-note">${note}</p>` : ""}
    </div>`;
  const video = videoIds.map((id, i) => renderVideo(id, `${project.title}${videoIds.length > 1 ? `, video ${i + 1}` : ""}`, videoNotes[i])).join("");
  const game = project.game ? `
    <div class="game-block">
      <iframe class="game-frame" src="../../${project.game}" allow="${project.gamePermissions || 'fullscreen'}" allowfullscreen title="${project.title}, interactive game"></iframe>
      <a class="game-open" href="../../${project.game}" target="_blank" rel="noopener">Open game in full screen</a>
    </div>` : "";
  const embeddedTool = project.embeddedTool ? `
    <section class="embedded-tool">
      <p class="embedded-tool-note">${project.embeddedToolNote || ""}</p>
      <iframe class="embedded-tool-frame" src="../../${project.embeddedTool}" allow="camera; fullscreen" allowfullscreen title="Interval — Video & Live Sequencer"></iframe>
    </section>` : "";
  const imageSections = (project.imageSections || []).length ? project.imageSections.map(section => section.groups ? `
    <section class="project-info technical-rider">
      <h2>${section.title}</h2>
      <div>${section.groups.map(group => group.heading
        ? `<section class="rider-version"><h3>${group.heading}</h3>${group.paragraphs.map(paragraph => `<p>${paragraph}</p>`).join("")}</section>`
        : `<p>${group.label ? `<strong>${group.label}</strong><br>` : ""}${group.text}</p>`).join("")}</div>
    </section>` : `
    <section class="image-section">
      <h2>${section.title}</h2>
      <div class="gallery">
        ${section.images.map((image, i) => `<figure><img src="../../assets/images/${image}" alt="${project.title}, ${section.title.toLowerCase()} ${i + 1}" loading="lazy"></figure>`).join("")}
      </div>
      ${section.video ? renderVideo(section.video, `${project.title}, ${section.title}`) : ""}
    </section>`).join("") : "";
  const images = imageSections || ((project.images || []).length ? `
    ${project.imagesTitle ? `<section class="image-section"><h2>${project.imagesTitle}</h2>` : ""}
    <div class="gallery">
      ${project.images.map((image, i) => `<figure><img src="../../assets/images/${image}" alt="${project.title}, image ${i + 1}" loading="lazy"></figure>`).join("")}
    </div>
    ${project.imagesTitle ? "</section>" : ""}` : "");
  const description = project.description?.length ? `
    <section class="project-info">
      <h2>Description</h2>
      <div>${(Array.isArray(project.description) ? project.description : [project.description]).map(paragraph => `<p>${paragraph}</p>`).join("")}</div>
    </section>` : "";
  const customContent = project.customOrder === "squandering" ? `
    <section class="image-section">
      <h2>Photography</h2>
      <div class="gallery">
        ${project.photographyImages.map((image, i) => `<figure><img src="../../assets/images/${image}" alt="${project.title}, photograph ${i + 1}" loading="lazy"></figure>`).join("")}
      </div>
    </section>
    ${description}
    <section class="image-section">
      <h2>Box Sketch</h2>
      <div class="gallery">
        ${project.sketchImages.map((image, i) => `<figure><img src="../../assets/images/${image}" alt="${project.title}, box sketch ${i + 1}" loading="lazy"></figure>`).join("")}
      </div>
    </section>
    ${video}` : "";

  root.innerHTML = `
    <article class="project-page">
      <header class="project-header">
        <h1>${project.title}</h1>
        <div class="project-side">
          <time>${project.year}</time>
          <p class="project-type">${artworkTypes}</p>
          ${project.duration ? `<p class="project-type">${project.duration}</p>` : ""}
        </div>
        ${details ? `<ul class="project-meta">${details}</ul>` : ""}
      </header>
      ${customContent || `${game}${video}${description}${embeddedTool}${images}`}
    </article>`;
}
