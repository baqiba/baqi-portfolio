const list = document.querySelector("#project-list");

window.PROJECTS.forEach(project => {
  const link = document.createElement("a");
  link.className = "project-row";
  link.href = `projects/${project.slug}/`;
  link.innerHTML = `<span class="project-title">${project.title}</span><time>${project.year}</time>`;
  list.appendChild(link);
});
