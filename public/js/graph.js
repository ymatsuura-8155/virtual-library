/**
 * AURELIA VIRTUAL LIBRARY — Interactive 3-Book Relationship Constellation Graph (SVG)
 * Renders 1 center book + exactly 3 related books with curved labeled similarity edges,
 * dashed auxiliary cross-links, interactive hover previews, and click-to-navigate chains.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, textContent = null) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  if (textContent !== null) {
    el.textContent = textContent;
  }
  return el;
}

function formatScorePercent(score) {
  const num = Number(score);
  if (!Number.isFinite(num)) return '82%';
  const pct = num <= 1 ? Math.round(num * 100) : Math.round(num);
  return `${Math.min(99, Math.max(50, pct))}%`;
}

function wrapJapaneseTitle(title, maxChars = 11, maxLines = 2) {
  const str = String(title || '').trim();
  if (str.length <= maxChars) return [str];
  const lines = [];
  let cursor = 0;
  while (cursor < str.length && lines.length < maxLines) {
    const isLast = lines.length === maxLines - 1;
    if (isLast && str.length - cursor > maxChars) {
      lines.push(`${str.slice(cursor, cursor + maxChars - 1)}…`);
    } else {
      lines.push(str.slice(cursor, cursor + maxChars));
    }
    cursor += maxChars;
  }
  return lines;
}

function truncateText(text, maxLen) {
  const str = String(text || '').trim();
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1)}…`;
}

function estimatePillWidth(label) {
  // Approximate width for Japanese + ASCII characters at 11px font
  let units = 0;
  for (const ch of String(label || '')) {
    units += ch.charCodeAt(0) > 127 ? 11.4 : 6.8;
  }
  return Math.max(106, Math.min(248, Math.ceil(units + 22)));
}

/**
 * Render the 1-center + 3-related book correlation graph into an SVG element.
 */
export function renderRelationshipGraph({
  svgEl: containerSvg,
  previewEl,
  relatedButtonsEl,
  summaryEl,
  graph,
  onSelectBook,
  onHoverState,
}) {
  if (!containerSvg || !graph || !graph.center) return;

  containerSvg.setAttribute('viewBox', '0 0 720 500');
  containerSvg.classList.remove('has-hover');
  containerSvg.replaceChildren();
  if (previewEl) previewEl.hidden = true;

  const centerNode = graph.nodes.find((n) => n.isCenter) || {
    id: graph.center.id,
    book: graph.center,
    isCenter: true,
  };
  const relatedNodes = graph.nodes.filter((n) => !n.isCenter).slice(0, 3);

  if (summaryEl) {
    summaryEl.textContent = `中心1冊 + 関連${relatedNodes.length}冊`;
  }

  // Geometry constants designed for zero overlap between cards and curved edge pills
  const CENTER_POS = { x: 360, y: 245, w: 196, h: 92 };
  const RELATED_SLOTS = [
    {
      x: 142,
      y: 74,
      w: 204,
      h: 82,
      edgeStart: { x: 306, y: 200 },
      edgeEnd: { x: 186, y: 116 },
      ctrl: { x: 218, y: 180 },
      pill: { x: 204, y: 158 },
    },
    {
      x: 578,
      y: 74,
      w: 204,
      h: 82,
      edgeStart: { x: 414, y: 200 },
      edgeEnd: { x: 534, y: 116 },
      ctrl: { x: 502, y: 180 },
      pill: { x: 516, y: 158 },
    },
    {
      x: 360,
      y: 426,
      w: 214,
      h: 82,
      edgeStart: { x: 360, y: 291 },
      edgeEnd: { x: 360, y: 385 },
      ctrl: { x: 384, y: 338 },
      pill: { x: 360, y: 338 },
    },
  ];

  const posById = new Map();
  posById.set(centerNode.id, { ...CENTER_POS, slotIndex: -1 });
  relatedNodes.forEach((node, idx) => {
    const slot = RELATED_SLOTS[idx];
    if (slot) {
      posById.set(node.id, { ...slot, slotIndex: idx });
    }
  });

  // <defs>: radial aura, gold gradient, glow filter
  const defs = svgEl('defs');

  const auraGrad = svgEl('radialGradient', { id: 'centerAuraGrad', cx: '50%', cy: '50%', r: '50%' });
  auraGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#d89b3c', 'stop-opacity': '0.32' }),
    svgEl('stop', { offset: '60%', 'stop-color': '#c78c32', 'stop-opacity': '0.11' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#c78c32', 'stop-opacity': '0' })
  );
  defs.appendChild(auraGrad);

  const edgeGrad = svgEl('linearGradient', { id: 'edgeGoldGrad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
  edgeGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#c98e34' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#8e5f18' })
  );
  defs.appendChild(edgeGrad);

  const glowFilter = svgEl('filter', { id: 'brassGlow', x: '-25%', y: '-25%', width: '150%', height: '150%' });
  glowFilter.append(
    svgEl('feGaussianBlur', { stdDeviation: '4.5', result: 'blur' }),
    (() => {
      const merge = svgEl('feMerge');
      merge.append(svgEl('feMergeNode', { in: 'blur' }), svgEl('feMergeNode', { in: 'SourceGraphic' }));
      return merge;
    })()
  );
  defs.appendChild(glowFilter);

  containerSvg.appendChild(defs);

  // Architectural Astrolabe Backdrop Rings
  const backdropGroup = svgEl('g', { 'aria-hidden': 'true' });
  backdropGroup.append(
    svgEl('circle', { cx: 360, cy: 245, r: 196, class: 'graph-orbit-ring' }),
    svgEl('circle', { cx: 360, cy: 245, r: 132, class: 'graph-orbit-ring' }),
    svgEl('circle', { cx: 360, cy: 245, r: 108, fill: 'url(#centerAuraGrad)', class: 'graph-center-pulse' })
  );
  containerSvg.appendChild(backdropGroup);

  const secondaryEdgeGroup = svgEl('g', { class: 'graph-secondary-edges' });
  const primaryEdgeGroup = svgEl('g', { class: 'graph-primary-edges' });
  const edgeLabelsGroup = svgEl('g', { class: 'graph-edge-labels' });
  const nodesGroup = svgEl('g', { class: 'graph-nodes' });

  // Secondary auxiliary dashed edges between related books
  const secondaryEdges = (graph.edges || []).filter((e) => !e.isPrimary);
  for (const edge of secondaryEdges) {
    const a = posById.get(edge.source);
    const b = posById.get(edge.target);
    if (!a || !b || a.slotIndex < 0 || b.slotIndex < 0) continue;

    const pairKey = [a.slotIndex, b.slotIndex].sort().join('-');
    let d = '';
    if (pairKey === '0-1') {
      d = 'M 244 64 Q 360 18 476 64';
    } else if (pairKey === '0-2') {
      d = 'M 92 116 Q 48 312 253 426';
    } else if (pairKey === '1-2') {
      d = 'M 628 116 Q 672 312 467 426';
    } else {
      d = `M ${a.x} ${a.y} Q 360 245 ${b.x} ${b.y}`;
    }

    const path = svgEl('path', {
      d,
      class: 'graph-edge-secondary',
      'data-source': edge.source,
      'data-target': edge.target,
    });
    const titleEl = svgEl('title', {}, `${edge.label || '共通テーマ'} (${formatScorePercent(edge.score)})`);
    path.appendChild(titleEl);
    secondaryEdgeGroup.appendChild(path);
  }

  // Primary edges from center to each of the 3 related books
  const primaryEdgeByTarget = new Map();
  for (const edge of graph.edges || []) {
    if (edge.isPrimary) {
      primaryEdgeByTarget.set(edge.target, edge);
    }
  }

  relatedNodes.forEach((node, idx) => {
    const slot = RELATED_SLOTS[idx];
    if (!slot) return;
    const edge = primaryEdgeByTarget.get(node.id) || {
      source: centerNode.id,
      target: node.id,
      label: node.relation || '関連テーマ',
      score: node.score ?? 0.82,
      isPrimary: true,
    };

    const pathD = `M ${slot.edgeStart.x} ${slot.edgeStart.y} Q ${slot.ctrl.x} ${slot.ctrl.y} ${slot.edgeEnd.x} ${slot.edgeEnd.y}`;
    const path = svgEl('path', {
      d: pathD,
      class: 'graph-edge-primary',
      'data-node-id': node.id,
    });
    primaryEdgeGroup.appendChild(path);

    // Relationship label + similarity percentage pill
    const pctText = formatScorePercent(edge.score ?? node.score);
    const shortReason = truncateText(edge.label || node.relation || '関連テーマ', 16);
    const pillText = `${shortReason} ${pctText}`;
    const pillWidth = estimatePillWidth(pillText);

    const pillGroup = svgEl('g', {
      class: 'graph-edge-label-group',
      'data-node-id': node.id,
    });
    pillGroup.append(
      svgEl('rect', {
        x: slot.pill.x - pillWidth / 2,
        y: slot.pill.y - 13,
        width: pillWidth,
        height: 26,
        rx: 13,
        class: 'graph-edge-pill',
      }),
      svgEl(
        'text',
        {
          x: slot.pill.x,
          y: slot.pill.y + 0.5,
          class: 'graph-edge-text',
        },
        pillText
      )
    );
    edgeLabelsGroup.appendChild(pillGroup);
  });

  // Render Center Node
  {
    const b = centerNode.book;
    const g = svgEl('g', {
      class: 'graph-node graph-node--center',
      'data-node-id': centerNode.id,
    });

    g.appendChild(
      svgEl('rect', {
        x: CENTER_POS.x - CENTER_POS.w / 2 - 4,
        y: CENTER_POS.y - CENTER_POS.h / 2 - 4,
        width: CENTER_POS.w + 8,
        height: CENTER_POS.h + 8,
        rx: 18,
        fill: 'none',
        stroke: 'rgba(184, 130, 46, 0.42)',
        'stroke-width': 1.4,
      })
    );

    g.appendChild(
      svgEl('rect', {
        x: CENTER_POS.x - CENTER_POS.w / 2,
        y: CENTER_POS.y - CENTER_POS.h / 2,
        width: CENTER_POS.w,
        height: CENTER_POS.h,
        rx: 14,
        class: 'graph-node__card',
        filter: 'url(#brassGlow)',
      })
    );

    g.appendChild(
      svgEl(
        'text',
        { x: CENTER_POS.x, y: CENTER_POS.y - 26, class: 'graph-node__badge' },
        `★ 選択中 · ${truncateText(b.category, 10)}`
      )
    );

    const titleLines = wrapJapaneseTitle(b.title, 12, 2);
    const titleEl = svgEl('text', {
      x: CENTER_POS.x,
      y: titleLines.length === 1 ? CENTER_POS.y + 2 : CENTER_POS.y - 6,
      class: 'graph-node__title',
    });
    titleLines.forEach((line, lineIdx) => {
      titleEl.appendChild(
        svgEl('tspan', { x: CENTER_POS.x, dy: lineIdx === 0 ? '0' : '16' }, line)
      );
    });
    g.appendChild(titleEl);

    g.appendChild(
      svgEl(
        'text',
        { x: CENTER_POS.x, y: CENTER_POS.y + 32, class: 'graph-node__author' },
        truncateText(b.author, 16)
      )
    );

    nodesGroup.appendChild(g);
  }

  // Hover & focus preview helper
  const showHoverForNode = (node, edge) => {
    containerSvg.classList.add('has-hover');
    containerSvg.querySelectorAll('.is-highlighted').forEach((el) => el.classList.remove('is-highlighted'));

    containerSvg
      .querySelectorAll(`[data-node-id="${CSS.escape(node.id)}"]`)
      .forEach((el) => el.classList.add('is-highlighted'));
    containerSvg
      .querySelectorAll(
        `.graph-edge-secondary[data-source="${CSS.escape(node.id)}"], .graph-edge-secondary[data-target="${CSS.escape(node.id)}"]`
      )
      .forEach((el) => el.classList.add('is-highlighted'));

    if (previewEl) {
      const b = node.book;
      const pct = formatScorePercent(edge?.score ?? node.score);
      const reason = edge?.label || node.relation || '関連テーマ';
      previewEl.replaceChildren();

      const top = document.createElement('div');
      top.className = 'graph-preview-card__top';

      const title = document.createElement('span');
      title.className = 'graph-preview-card__title';
      title.textContent = `${b.title} — ${b.author}`;

      const rel = document.createElement('span');
      rel.className = 'graph-preview-card__relation';
      rel.textContent = `${reason} · 類似度 ${pct}（クリックで移動 →）`;

      top.append(title, rel);

      const summary = document.createElement('p');
      summary.className = 'graph-preview-card__summary';
      summary.textContent = b.summary || '';

      previewEl.append(top, summary);
      previewEl.hidden = false;
    }

    onHoverState?.(true, node);
  };

  const clearHover = () => {
    containerSvg.classList.remove('has-hover');
    containerSvg.querySelectorAll('.is-highlighted').forEach((el) => el.classList.remove('is-highlighted'));
    if (previewEl) previewEl.hidden = true;
    onHoverState?.(false, null);
  };

  // Render the 3 Related Nodes
  relatedNodes.forEach((node, idx) => {
    const slot = RELATED_SLOTS[idx];
    if (!slot) return;
    const b = node.book;
    const edge = primaryEdgeByTarget.get(node.id);
    const pct = formatScorePercent(edge?.score ?? node.score);
    const reason = edge?.label || node.relation || '関連テーマ';

    const g = svgEl('g', {
      class: 'graph-node graph-node--related',
      'data-node-id': node.id,
      tabindex: '0',
      role: 'button',
      'aria-label': `関連図書: ${b.title}（${b.author}）。関係: ${reason}、類似度 ${pct}。クリックして詳細へ移動`,
    });

    g.appendChild(
      svgEl('rect', {
        x: slot.x - slot.w / 2,
        y: slot.y - slot.h / 2,
        width: slot.w,
        height: slot.h,
        rx: 13,
        class: 'graph-node__card',
      })
    );

    g.appendChild(
      svgEl(
        'text',
        { x: slot.x, y: slot.y - 23, class: 'graph-node__badge' },
        `${truncateText(b.category, 10)} · ${pct}`
      )
    );

    const titleLines = wrapJapaneseTitle(b.title, 13, 2);
    const titleEl = svgEl('text', {
      x: slot.x,
      y: titleLines.length === 1 ? slot.y + 3 : slot.y - 5,
      class: 'graph-node__title',
    });
    titleLines.forEach((line, lineIdx) => {
      titleEl.appendChild(
        svgEl('tspan', { x: slot.x, dy: lineIdx === 0 ? '0' : '15' }, line)
      );
    });
    g.appendChild(titleEl);

    g.appendChild(
      svgEl(
        'text',
        { x: slot.x, y: slot.y + 28, class: 'graph-node__author' },
        truncateText(b.author, 16)
      )
    );

    g.addEventListener('mouseenter', () => showHoverForNode(node, edge));
    g.addEventListener('mouseleave', clearHover);
    g.addEventListener('focus', () => showHoverForNode(node, edge));
    g.addEventListener('blur', clearHover);
    g.addEventListener('click', () => {
      onSelectBook?.(b.id, { fromGraph: true });
    });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectBook?.(b.id, { fromGraph: true });
      }
    });

    nodesGroup.appendChild(g);
  });

  containerSvg.append(secondaryEdgeGroup, primaryEdgeGroup, edgeLabelsGroup, nodesGroup);

  // Also render accessible 3-button quick jump strip below SVG
  if (relatedButtonsEl) {
    relatedButtonsEl.replaceChildren();
    relatedNodes.forEach((node) => {
      const b = node.book;
      const edge = primaryEdgeByTarget.get(node.id);
      const pct = formatScorePercent(edge?.score ?? node.score);
      const reason = edge?.label || node.relation || '関連テーマ';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'related-jump-btn';
      btn.dataset.bookId = b.id;

      const t = document.createElement('span');
      t.className = 'related-jump-btn__title';
      t.textContent = b.title;

      const r = document.createElement('span');
      r.className = 'related-jump-btn__reason';
      r.textContent = `${reason} · ${pct}`;

      btn.append(t, r);
      btn.addEventListener('mouseenter', () => showHoverForNode(node, edge));
      btn.addEventListener('mouseleave', clearHover);
      btn.addEventListener('click', () => {
        onSelectBook?.(b.id, { fromGraph: true });
      });

      relatedButtonsEl.appendChild(btn);
    });
  }
}
