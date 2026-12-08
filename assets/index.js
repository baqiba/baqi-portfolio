const list = document.querySelector("#project-list");

window.PROJECTS.forEach(project => {
  const link = document.createElement("a");
  link.className = "project-row";
  link.href = `projects/${project.slug}/`;
  const artworkTypes = (Array.isArray(project.type) ? project.type : [project.type]).join("<br>");
  link.innerHTML = `
    <span class="project-title">${project.title}</span>
    <span class="project-row-side">
      <time>${project.year}</time>
      <span class="project-row-type">${artworkTypes}</span>
    </span>`;
  list.appendChild(link);
});
