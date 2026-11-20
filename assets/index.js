const list = document.querySelector("#project-list");

window.PROJECTS.forEach((project, index) => {
  const link = document.createElement("a");
  link.className = "project-row";
  link.href = `projects/${project.slug}/`;
  link.innerHTML = `
    <span class="project-number">${String(index + 1).padStart(2, "0")}</span>
    <span class="project-title">${project.title}</span>
    <span class="project-type">${project.type}</span>
    <time>${project.year}</time>`;
  list.appendChild(link);
});
