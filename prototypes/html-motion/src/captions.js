// Karaoke caption page for time t: the word being spoken lights up; built from plan.captions.
export function createCaptions(node, pages) {
  return function draw(t) {
    const page = pages.find(p => t >= p.start - 0.05 && t < p.end + 0.25);
    node.textContent = '';
    if (!page) return;
    const box = document.createElement('span');
    box.className = 'page';
    const current = page.words.findLastIndex(w => t >= w.start);
    page.words.forEach((w, i) => {
      if (i) box.append(' ');
      const b = document.createElement('b');
      b.textContent = w.word;
      if (i === current) b.className = 'on';
      box.append(b);
    });
    node.append(box);
  };
}
