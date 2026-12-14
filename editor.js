(function () {
  'use strict';

  const months = Array.from({length: 12}, (_, index) => index + 1);
  const lastMonth = months.at(-1);
  // A shared activity name has one tone across years, regardless of row order or yearly IDs.
  function activityTone(name) {
    let code = 58;
    for (const ch of name.normalize('NFC').trim()) {
      code = (Math.imul(code, 31) + ch.codePointAt(0)) >>> 0;
    }
    return String(code % 15);
  }
  const $ = id => document.getElementById(id);
  const dataNode = (tag, text = '', className = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const messageFor = {
    ROADMAP_DUPLICATE: '같은 이름의 활동이 이미 있어요.',
    INVALID_ROADMAP: '활동 이름과 일정 위치를 확인해 주세요.',
    ROADMAP_LIMIT: '저장 가능한 활동 또는 일정 수를 넘었습니다.',
    ROADMAP_CONFLICT: '다른 곳에서 먼저 수정했어요. 최신 내용에서 다시 저장해 주세요.',
    ROADMAP_ACTIVITY_NOT_EMPTY: '이 활동의 일정을 옮기거나 삭제하면 활동을 삭제할 수 있어요.',
    ROADMAP_LAST_ACTIVITY: '로드맵에는 활동이 하나 이상 있어야 해요.',
  };

  function command(label, name, className) {
    const button = dataNode('button', label, className);
    button.type = 'button';
    button.dataset.command = name;
    return button;
  }

  function calendarTable(titleId) {
    const table = dataNode('table', '', 'roadmap-calendar');
    table.setAttribute('aria-labelledby', titleId);
    table.append(dataNode('colgroup'));
    const head = table.createTHead();
    const quarters = head.insertRow();
    quarters.className = 'roadmap-quarter-row';
    const activity = dataNode('th', '활동', 'roadmap-activity-heading');
    activity.rowSpan = 2;
    activity.scope = 'col';
    quarters.append(activity);
    for (let quarter = 1; quarter <= 4; quarter++) {
      const columns = dataNode('colgroup');
      columns.span = 3;
      table.insertBefore(columns, head);
      const label = dataNode('th', quarter + '분기');
      label.colSpan = 3;
      label.scope = 'colgroup';
      quarters.append(label);
    }
    const monthRow = head.insertRow();
    for (const month of months) {
      const th = dataNode('th', month + '월');
      th.scope = 'col';
      th.dataset.month = month;
      monthRow.append(th);
    }
    return table;
  }

  function calendarLanes(events) {
    // Stack single-month cards in one cell, then pack all cells by start month.
    const singles = new Map(), blocks = [];
    for (const event of events) {
      if (event.month == null) continue;
      const start = event.month, end = event.endMonth ?? start;
      if (start === end && singles.has(start)) {
        singles.get(start).push(event);
        continue;
      }
      const cards = [event];
      blocks.push({start, end, cards});
      if (start === end) singles.set(start, cards);
    }
    blocks.sort((a, b) => a.start - b.start || b.end - a.end);
    const lanes = [];
    for (const block of blocks) {
      const available = lanes.find(lane => lane.at(-1).end < block.start);
      if (available) available.push(block);
      else lanes.push([block]);
    }
    return lanes.length ? lanes : [[]];
  }

  // Lay out the whole year, independent of the scroll position and the device's screen size.
  function yearImage(state, year, viewport) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const width = 1920, margin = 40, left = 260, column = 135, right = width - margin;
    const top = 100, body = 192, gap = 5;
    const family = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    const font = (size, weight) => weight + ' ' + size + 'px ' + family;
    const labels = viewport.querySelectorAll('.roadmap-activity-button');
    const rows = state.activities.map(({id, name}, i) => {
      const style = getComputedStyle(labels[i]);
      const color = key => style.getPropertyValue('--' + key).trim();
      return {name, wash:color('wash'), ink:color('text'), dot:color('dot'),
        lanes:calendarLanes(state.events.filter(event => event.activityId === id))};
    });
    const other = state.events.filter(event => event.month == null).map(event => event.title);

    function wrap(value, limit) {
      const lines = [];
      let line = '';
      for (const word of value.trim().split(/\s+/)) {
        const joined = line ? line + ' ' + word : word;
        if (ctx.measureText(joined).width <= limit) {
          line = joined;
          continue;
        }
        if (line) lines.push(line);
        line = '';
        for (const ch of word) {
          if (line && ctx.measureText(line + ch).width > limit) {
            lines.push(line);
            line = '';
          }
          line += ch;
        }
      }
      if (line) lines.push(line);
      return lines;
    }
    // Prefer a 16:9 slide. Grow the page for dense schedules rather than truncate titles.
    const stack = items => items.reduce((sum, item) => sum + item.height + gap, 0) - gap;
    let size, lineHeight, footer, height;
    for (size of [21, 20, 19, 18, 17, 16]) {
      lineHeight = Math.ceil(size * 1.25);
      for (const row of rows) {
        ctx.font = font(size + 2, 700);
        row.text = wrap(row.name, left - margin - 38);
        ctx.font = font(size, 600);
        for (const lane of row.lanes) {
          for (const block of lane) {
            block.width = (block.end - block.start + 1) * column - 10;
            block.items = block.cards.map(event => {
              const text = wrap(event.title, block.width - 12);
              return {text, height:text.length * lineHeight + 14};
            });
            block.height = stack(block.items);
          }
          lane.height = Math.max(lineHeight + 14, ...lane.map(block => block.height));
        }
        row.height = Math.max(stack(row.lanes), row.text.length * (lineHeight + 2)) + 16;
      }
      ctx.font = font(size, 600);
      footer = wrap(other.join(' · '), right - left - 24);
      height = body + rows.reduce((h, row) => h + row.height, 0) + margin;
      if (footer.length) height += footer.length * lineHeight + 32;
      if (height <= 1080) break;
    }
    const extra = Math.max(0, 1080 - height) / Math.max(1, rows.length);
    height = Math.max(1080, height);
    // Bound the bitmap memory on mobile, including boards with hundreds of events.
    const scale = Math.min(2, Math.sqrt(16000000 / (width * height)), 16384 / height);
    canvas.width = Math.floor(width * scale);
    canvas.height = Math.floor(height * scale);
    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';
    const navy = '#20334d', rule = '#d4deea', light = '#e8edf3';
    function box(x, y, w, h, color, radius = 0) {
      ctx.fillStyle = color;
      if (!radius || !ctx.roundRect) return ctx.fillRect(x, y, w, h);
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radius);
      ctx.fill();
    }
    function write(lines, x, y, face, color, align = 'center', step = lineHeight) {
      ctx.font = face;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      lines.forEach((text, i) => ctx.fillText(text, x, y + (i - (lines.length - 1) / 2) * step));
    }
    box(0, 0, width, height, '#fff');
    write([year + '년 연간 로드맵'], margin, 54, font(44, 750), navy, 'left');
    write(['활동 ' + rows.length + '개   ·   일정 ' + state.events.length + '건'],
      right, 56, font(23, 600), '#455d78', 'right');
    box(margin, top, right - margin, body - top, navy);
    write(['활동'], margin + 24, (top + body) / 2, font(23, 700), '#fff', 'left');
    for (let q = 0; q < 4; q++) {
      const x = left + q * column * 3;
      box(x, top, column * 3, 46, q % 2 ? '#304e73' : '#254364');
      write([q + 1 + '분기'], x + column * 1.5, top + 23, font(22, 700), '#fff');
    }
    box(left, top + 46, right - left, 46, '#edf3fa');
    for (const m of months) write([m + '월'], left + (m - .5) * column, body - 23, font(21, 700), navy);
    const bottom = height - margin - (footer.length ? footer.length * lineHeight + 32 : 0);
    box(margin, body, left - margin, bottom - body, '#f7f9fc');
    for (let i = 0; i <= 12; i++) {
      box(left + column * i, top + 46, 1, bottom - top - 46, i % 3 ? light : rule);
    }
    let y = body;
    for (const row of rows) {
      const h = row.height + extra;
      box(margin, y, right - margin, 1, rule);
      box(margin, y + 8, 6, h - 16, row.dot, 3);
      write(row.text, margin + 22, y + h / 2, font(size + 2, 700), row.ink, 'left', lineHeight + 2);
      let laneY = y + (h - stack(row.lanes)) / 2;
      for (const lane of row.lanes) {
        for (const block of lane) {
          const x = left + (block.start - 1) * column + 5;
          let itemY = laneY + (lane.height - block.height) / 2;
          for (const item of block.items) {
            box(x, itemY, block.width, item.height, row.wash, 8);
            write(item.text, x + block.width / 2, itemY + item.height / 2, font(size, 600), row.ink);
            itemY += item.height + gap;
          }
        }
        laneY += lane.height + gap;
      }
      y += h;
    }
    box(margin, y, right - margin, 1.5, rule);
    if (footer.length) {
      const middle = (y + height - margin) / 2;
      write(['연간 및 기타 기록'], margin + 22, middle, font(21, 700), navy, 'left');
      write(footer, left + 12, middle, font(size, 600), '#455d78', 'left');
    }
    return canvas;
  }

  function calendarViewport(title, table) {
    const viewport = dataNode('div', '', 'roadmap-viewport');
    viewport.tabIndex = 0;
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-labelledby', title.id);
    viewport.append(table);
    return viewport;
  }

  function renderHistoryDetails(state, undated) {
    const details = dataNode('div', '', 'roadmap-history-section');
    if (undated.childElementCount) {
      const uncertain = dataNode('section', '', 'roadmap-history-section');
      uncertain.append(dataNode('h2', '연간 및 기타 기록'), undated);
      details.append(uncertain);
    }
    return details;
  }

  function draggableButton(label, name, type, id, className, icon = '') {
    const button = command('', name, className);
    button.dataset.dragKind = type;
    button.dataset.key = id;
    const title = dataNode('span', label, 'roadmap-item-label');
    if (icon) {
      const emoji = dataNode('span', icon, 'roadmap-item-icon');
      emoji.setAttribute('aria-hidden', 'true');
      const contents = dataNode('span');
      contents.append(emoji, ' ', title);
      button.append(contents);
    } else {
      button.append(title);
    }
    return button;
  }

  function activityButton({id, name, icon = ''}) {
    const button = draggableButton(name, 'edit-activity', 'activity', id, 'roadmap-activity-button');
    button.dataset.tone = activityTone(name);
    const emoji = dataNode('span', icon, 'roadmap-activity-icon');
    emoji.setAttribute('aria-hidden', 'true');
    button.prepend(emoji);
    return button;
  }

  function create(root, {read, save, onAuth}) {
    const dialog = $('planEditor'), form = $('planForm');
    const input = $('roadmapEditorName'), activitySelect = $('roadmapEditorActivity');
    const monthSelect = $('roadmapEditorMonth'), positionSelect = $('roadmapEditorPosition');
    const endMonthSelect = $('roadmapEditorEndMonth');
    const saveButton = $('roadmapEditorSave'), closeButton = $('roadmapEditorClose');
    const editorTitle = $('roadmapEditorTitle');
    const editorActions = $('roadmapEditorActions'), deleteButton = $('roadmapEditorDelete');
    const deleteHint = $('roadmapEditorDeleteHint'), deleteConfirm = $('roadmapEditorDeleteConfirm');
    const deletePrompt = $('roadmapEditorDeletePrompt'), deleteCancel = $('roadmapEditorDeleteCancel');
    const deleteApply = $('roadmapEditorDeleteApply');
    const errorBox = $('roadmapEditorError');
    const details = $('roadmapEditorDetails'), detailList = $('roadmapEditorDetailList');
    let state, status, viewport, toolbar, editing, generation = 0, busy = false, attempt, drag, ignoreClick;
    let activeYear = 2027, pickingDelete = false, deleteEventCount = null;
    let lastTap;

    async function downloadYear() {
      const current = generation, source = state, year = activeYear;
      let canvas;
      setBusy(true);
      status.textContent = '연간 로드맵을 한 장으로 만들고 있어요.';
      try {
        canvas = yearImage(source, year, viewport);
        const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (current !== generation || source !== state || year !== activeYear) return;
        if (!image) throw Error('PNG');
        const link = document.createElement('a');
        const url = URL.createObjectURL(image);
        link.href = url;
        link.download = year + '년_연간_로드맵.png';
        document.body.append(link);
        try {
          link.click();
          status.textContent = year + '년 로드맵 PNG 다운로드를 요청했어요.';
        } finally {
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        }
      } catch {
        if (current === generation) status.textContent = '이미지를 만들지 못했어요. 다시 시도해 주세요.';
      } finally {
        if (canvas) canvas.width = 0;
        if (current === generation) setBusy(false);
      }
    }

    function eventButton(event, activity) {
      const {id, title, month, endMonth, period} = event;
      const button = draggableButton(title, 'edit-event', 'event', id, 'roadmap-event-button', activity.itemIcon);
      button.dataset.tone = activityTone(activity.name);
      let date = month === null ? (period || '월 미확인') : month + '월';
      if (endMonth > month) {
        date += '~' + endMonth + '월';
        button.classList.add('roadmap-range-card');
        button.firstElementChild.classList.add('roadmap-range-title');
      }
      button.setAttribute('aria-label', activity.name + ' ' + date + ' ' + title);
      if (month === null) {
        button.classList.add('roadmap-history-item');
        button.append(dataNode('small', date, 'roadmap-history-item-meta'));
      } else {
        for (const edge of ['start','end']) {
          const handle = dataNode('span', '', 'roadmap-resize-handle');
          handle.dataset.resize = edge;
          handle.title = edge === 'start' ? '끌어서 시작 월 조절' : '끌어서 종료 월 조절';
          handle.setAttribute('aria-hidden', 'true');
          button.append(handle);
        }
      }
      return button;
    }

    function buildCalendar(undated) {
      const table = calendarTable('roadmapMonthTitle');
      table.setAttribute('aria-describedby', 'roadmapPlanNote');
      if (undated) table.classList.add('roadmap-history-calendar');

      const eventsByActivity = new Map();
      for (const event of state.events) {
        if (!eventsByActivity.has(event.activityId)) eventsByActivity.set(event.activityId, []);
        eventsByActivity.get(event.activityId).push(event);
      }
      for (const activity of state.activities) {
        const events = eventsByActivity.get(activity.id) ?? [];
        const lanes = calendarLanes(events);
        const group = table.createTBody();
        group.dataset.activityId = activity.id;
        const title = dataNode('th');
        title.rowSpan = lanes.length;
        title.scope = title.rowSpan > 1 ? 'rowgroup' : 'row';
        title.append(activityButton(activity));
        if (undated) {
          for (const event of events.filter(item => item.month === null)) {
            const item = dataNode('li');
            item.append(eventButton(event, activity));
            undated.append(item);
          }
        }
        for (const lane of lanes) {
          const row = group.insertRow();
          row.className = 'roadmap-month-row';
          row.dataset.activityId = activity.id;
          const byStart = new Map(lane.map(block => [block.start, block]));
          for (let month = 1; month <= lastMonth;) {
            const cell = row.insertCell();
            cell.dataset.month = month;
            const block = byStart.get(month);
            if (block) {
              cell.colSpan = block.end - month + 1;
              for (const event of block.cards) cell.append(eventButton(event, activity));
            }
            month += cell.colSpan;
          }
        }
        group.rows[0].prepend(title);
      }
      return table;
    }

    function render() {
      lastTap = undefined;
      const scrollLeft = viewport?.scrollLeft ?? 0;
      const history = activeYear === 2026;
      const undated = history ? dataNode('ul', '', 'roadmap-history-undated') : null;
      const title = dataNode('h2', history ? '월별 활동 기록' : '월별 활동 계획', 'roadmap-plan-title');
      title.id = 'roadmapMonthTitle';
      toolbar = dataNode('div', '', 'roadmap-toolbar');
      const undoButton = command('실행 취소', 'undo', 'roadmap-undo');
      undoButton.disabled = busy || !state.undo;
      if (state.undo) undoButton.title = state.undo.label + ' 취소';
      const pickDelete = command('일정 삭제', 'pick-delete', 'roadmap-delete-shortcut');
      pickDelete.setAttribute('aria-pressed', 'false');
      pickDelete.disabled = busy || state.events.length === 0;
      const actions = dataNode('div', '', 'roadmap-toolbar-actions');
      actions.append(undoButton, pickDelete, command('활동 추가', 'add-activity'),
        command('일정 추가', 'add-event', 'primary'));
      const note = dataNode('p', '빈칸 두 번 눌러 추가 · 카드 클릭으로 수정 · 가운데를 끌어 이동 · 양끝을 끌어 기간 조절', 'roadmap-plan-note');
      note.id = 'roadmapPlanNote';
      const download = command('한 장 다운로드', 'download', 'roadmap-download');
      download.title = activeYear + '년 전체 로드맵을 고해상도 PNG로 저장';
      toolbar.append(title, note, download, actions);
      viewport = calendarViewport(title, buildCalendar(undated));
      status = dataNode('p', '', 'roadmap-status');
      status.setAttribute('role', 'status');
      status.tabIndex = -1;
      const board = dataNode('div', '', 'roadmap-board');
      board.append(toolbar, status, viewport);
      if (history) {
        root.replaceChildren(board, renderHistoryDetails(state, undated));
      } else {
        root.replaceChildren(board);
      }
      viewport.scrollLeft = scrollLeft;
    }

    function selectOptions(select, choices, preferred) {
      select.replaceChildren(...choices.map(({value, label}) => new Option(label, value)));
      if (preferred != null && choices.some(option => String(option.value) === String(preferred))) {
        select.value = preferred;
      }
    }

    function updateEndMonths(preferred) {
      const start = Number(monthSelect.value);
      const endMonths = start ? months.filter(month => month > start) : [];
      selectOptions(endMonthSelect, [{value: '', label: '한 달'},
        ...endMonths.map(value => ({value, label: value + '월'}))], preferred);
      endMonthSelect.disabled = !endMonths.length;
    }

    function editorError(message = '') {
      errorBox.hidden = !message;
      errorBox.textContent = message;
    }

    function showRecordDetails(event) {
      const fields = [['대상', event?.group], ['상태', event?.status], ['기간', event?.period], ['메모', event?.detail]];
      detailList.replaceChildren(...fields.flatMap(([label, value]) => value
        ? [dataNode('dt', label), dataNode('dd', value)]
        : []));
      details.open = false;
      details.hidden = !detailList.childElementCount;
    }

    function deletionBlock() {
      if (!editing?.id || !state) return '';
      if (!editing.isActivity) {
        return state.events.some(event => event.id === editing.id) ? '' : '이미 삭제된 일정이에요.';
      }
      if (!state.activities.some(activity => activity.id === editing.id)) return '이미 삭제된 활동이에요.';
      if (state.activities.length <= 1) return messageFor.ROADMAP_LAST_ACTIVITY;
      return '';
    }

    function updateDeleteControls() {
      const blocked = deletionBlock();
      deleteButton.hidden = !editing?.id;
      deleteButton.textContent = editing?.isActivity ? '활동 삭제' : '일정 삭제';
      deleteButton.disabled = busy || Boolean(blocked);
      deleteHint.hidden = !blocked;
      deleteHint.textContent = blocked;
      deleteApply.disabled = busy || Boolean(blocked);
      deleteCancel.disabled = busy;
    }

    function closeDeleteConfirmation() {
      deleteEventCount = null;
      deleteConfirm.hidden = true;
      editorActions.hidden = false;
    }

    function open(button, placement) {
      const type = button.dataset.command;
      const id = button.dataset.key;
      const isActivity = type.endsWith('activity');
      const activity = isActivity ? state.activities.find(row => row.id === id) : undefined;
      const event = !isActivity ? state.events.find(row => row.id === id) : undefined;
      editing = {type, id, isActivity, source: button};
      editorTitle.textContent = (isActivity ? '활동 ' : '일정 ') + (id ? '수정' : '추가');
      $('roadmapEditorNameLabel').textContent = isActivity ? '활동 이름' : '일정 이름';
      input.value = activity?.name ?? event?.title ?? '';
      input.maxLength = isActivity ? 48 : 60;
      $('roadmapEditorPlacement').hidden = isActivity;
      $('roadmapEditorPositionField').hidden = !activity;
      selectOptions(activitySelect, state.activities.map(row => ({value: row.id, label: row.name})),
        event?.activityId ?? placement?.activityId);
      const monthChoices = months.map(value => ({value, label: value + '월'}));
      if (activeYear === 2026) monthChoices.unshift({value: '', label: '월 미확인'});
      selectOptions(monthSelect, monthChoices, event?.month ?? placement?.month ?? '');
      updateEndMonths(event?.endMonth);
      selectOptions(positionSelect, state.activities.map((_, value) => ({value, label: (value + 1) + '번째 행'})),
        state.activities.indexOf(activity));
      showRecordDetails(event);
      closeDeleteConfirmation();
      setBusy(false);
      editorError();
      dialog.showModal();
      if (activity) editorTitle.focus({preventScroll:true});
      else input.focus();
    }

    function setBusy(value) {
      busy = value;
      saveButton.disabled = value || Boolean(editing?.stale);
      closeButton.disabled = value;
      updateDeleteControls();
      for (const control of toolbar?.querySelectorAll('button') ?? []) {
        const unavailable = (control.dataset.command === 'undo' && !state?.undo) ||
          (control.dataset.command === 'pick-delete' && !state?.events.length);
        control.disabled = value || unavailable;
      }
    }

    function focusAction(action, old) {
      if (action.type.endsWith('event')) {
        const event = action.id ? state.events.find(item => item.id === action.id) : state.events.at(-1);
        const button = [...root.querySelectorAll('[data-command="edit-event"]')].find(node => node.dataset.key === event?.id);
        if (button) {
          const ownerCell = button.closest('td');
          if (!ownerCell) {
            button.focus();
            return;
          }
          const cell = ownerCell.getBoundingClientRect(), box = viewport.getBoundingClientRect();
          const left = viewport.querySelector('thead th').getBoundingClientRect().right;
          if (cell.left < left || cell.width > box.right - left) viewport.scrollLeft += cell.left - left;
          else if (cell.right > box.right) viewport.scrollLeft += cell.right - box.right;
          button.focus({preventScroll: true});
        }
      } else {
        const id = action.id ?? state.activities.at(-1)?.id;
        const button = [...root.querySelectorAll('[data-command="edit-activity"]')].find(node => node.dataset.key === id);
        button?.focus({preventScroll: true});
        if (old?.isConnected) old.blur();
      }
    }

    async function commit(action) {
      if (!state || busy) return;
      const current = generation, year = activeYear;
      const key = JSON.stringify(action);
      if (attempt?.key !== key) attempt = {key, id: crypto.randomUUID()};
      const request = {action, baseRevision: state.revision, requestId: attempt.id};
      const deleting = action.type.startsWith('delete-');
      setBusy(true);
      editorError();
      if (!status) status = dataNode('p');
      status.textContent = deleting ? '삭제 중…' : action.type === 'undo' ? '되돌리는 중…' : '저장 중...';
      try {
        const updated = await save(request, year);
        if (current !== generation) return;
        const previous = editing?.source;
        if (dialog.open) dialog.close();
        state = updated;
        attempt = null;
        render();
        if (action.type === 'undo') {
          status.textContent = '마지막 변경을 되돌렸어요.';
          status.focus({preventScroll:true});
        } else if (deleting) {
          status.textContent = action.type === 'delete-event' ? '일정을 삭제했어요.' : '활동을 삭제했어요.';
          status.focus({preventScroll:true});
        } else {
          status.textContent = '저장했어요.';
          focusAction(action, previous);
        }
      } catch (error) {
        if (current !== generation) return;
        if (['AUTH_REQUIRED', 'ACCESS_DENIED'].includes(error.message)) {
          onAuth();
          return;
        }
        if (editing && error.message === 'ROADMAP_CONFLICT') editing.stale = true;
        let message = messageFor[error.message] ?? '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
        if (action.type === 'undo') {
          message = error.message === 'ROADMAP_CONFLICT'
            ? '최신 변경이 달라졌어요. 내용을 확인해 주세요.'
            : '변경을 되돌리지 못했어요. 잠시 뒤 다시 시도해 주세요.';
        }
        if (['ROADMAP_CONFLICT', 'ROADMAP_ACTIVITY_NOT_EMPTY', 'ROADMAP_LAST_ACTIVITY'].includes(error.message)) {
          try {
            const latest = await read(year);
            if (current !== generation) return;
            if (editing && latest.revision !== state.revision) editing.stale = true;
            state = latest;
            render();
            if (dialog.open && deleting) {
              showRecordDetails(editing?.isActivity ? null : latest.events.find(item => item.id === editing?.id));
              closeDeleteConfirmation();
              editorTitle.focus({preventScroll:true});
            }
            if (editing?.stale) {
              message = deleting
                ? '다른 곳에서 먼저 수정했어요. 최신 내용으로 삭제를 다시 확인하거나 창을 닫고 편집을 다시 열어 주세요.'
                : '다른 곳에서 먼저 수정했어요. 작성한 내용을 복사한 뒤 창을 닫고 최신 항목을 다시 열어 주세요.';
            }
          } catch (readError) {
            if (current !== generation) return;
            if (['AUTH_REQUIRED','ACCESS_DENIED'].includes(readError.message)) return onAuth();
            if (error.message === 'ROADMAP_CONFLICT') {
              message = '최신 로드맵을 불러오지 못했어요. 새로고침하고 다시 시도해 주세요.';
            }
          }
        }
        status.textContent = message;
        if (dialog.open) editorError(message);
      } finally {
        if (current === generation) setBusy(false);
      }
    }

    function selectForDeletion(value) {
      pickingDelete = value;
      root.toggleAttribute('data-pick-delete', value);
      const control = toolbar?.querySelector('[data-command="pick-delete"]');
      control?.setAttribute('aria-pressed', String(value));
      if (status) status.textContent = value ? '삭제할 일정 카드를 눌러 주세요.' : '';
    }

    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && drag) {
        event.preventDefault();
        endDrag(false);
        return;
      }
      if (event.key !== 'Escape' || !pickingDelete || dialog.open) return;
      event.preventDefault();
      selectForDeletion(false);
      toolbar.querySelector('[data-command="pick-delete"]')?.focus();
    });
    function addAtCell(event, tap = false) {
      const cell = event.target;
      const previous = lastTap;
      lastTap = undefined;
      if (!state || busy || drag || pickingDelete || dialog.open || !viewport?.contains(cell) ||
          !cell.matches('td[data-month]') || cell.childElementCount) return;
      // Touch browsers don't always dispatch dblclick. Count taps only on the same cell.
      if (tap) {
        const now = performance.now();
        if (previous?.cell !== cell || now - previous.time > 400) {
          lastTap = {cell, time: now};
          return;
        }
      }
      event.preventDefault();
      open(toolbar.querySelector('[data-command="add-event"]'), {
        activityId: cell.closest('tbody').dataset.activityId, month: Number(cell.dataset.month),
      });
    }
    root.addEventListener('dblclick', addAtCell);
    root.addEventListener('click', event => {
      const button = event.target.closest('button[data-command]');
      if (!button && event.pointerType !== 'mouse') return addAtCell(event, true);
      lastTap = undefined;
      if (!button || !state || busy || drag ||
          (event.detail && button === ignoreClick?.button && performance.now() < ignoreClick.until)) return;
      const action = button.dataset.command;
      if (action === 'download') {
        if (pickingDelete) selectForDeletion(false);
        void downloadYear();
        return;
      }
      if (action === 'pick-delete') {
        if (state.events.length) selectForDeletion(!pickingDelete);
        return;
      }
      if (pickingDelete) {
        if (action === 'edit-activity') return;
        selectForDeletion(false);
        if (action === 'edit-event') {
          open(button);
          askDeleteConfirmation();
          return;
        }
      }
      if (action === 'undo') {
        if (state.undo) void commit({type:'undo', id:state.undo.id});
        return;
      }
      open(button);
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!editing || editing.stale || !deleteConfirm.hidden) return;
      const action = {type: editing.type.replace('edit-', 'update-')};
      if (editing.id) action.id = editing.id;
      if (editing.isActivity) {
        action.name = input.value;
        if (editing.id) action.position = Number(positionSelect.value);
      } else {
        action.title = input.value;
        action.activityId = activitySelect.value;
        action.month = monthSelect.value === '' ? null : Number(monthSelect.value);
        action.endMonth = endMonthSelect.value === '' ? null : Number(endMonthSelect.value);
      }
      void commit(action);
    });
    function askDeleteConfirmation() {
      if (busy || !editing?.id || deletionBlock()) return;
      const entry = (editing.isActivity ? state.activities : state.events).find(item => item.id === editing.id);
      const quotedName = '‘' + (entry.name ?? entry.title) + '’';
      if (editing.isActivity) {
        deleteEventCount = state.events.filter(event => event.activityId === editing.id).length;
        deletePrompt.textContent = deleteEventCount
          ? quotedName + ' 활동과 연결된 일정 ' + deleteEventCount + '개를 함께 삭제할까요?'
          : quotedName + ' 활동을 삭제할까요?';
      } else {
        deletePrompt.textContent = quotedName + ' 일정을 삭제할까요?';
      }
      editorActions.hidden = true;
      deleteConfirm.hidden = false;
      editorError();
      deleteCancel.focus();
    }
    deleteButton.addEventListener('click', askDeleteConfirmation);
    function cancelDelete() {
      closeDeleteConfirmation();
      deleteButton.focus();
    }
    deleteCancel.addEventListener('click', cancelDelete);
    deleteApply.addEventListener('click', () => {
      if (busy || deleteConfirm.hidden || !editing?.id || deletionBlock()) return;
      deletePrompt.focus({preventScroll:true});
      const {id, isActivity} = editing;
      const action = isActivity ? {type:'delete-activity', id, expectedEventCount:deleteEventCount} : {type:'delete-event', id};
      void commit(action);
    });
    monthSelect.addEventListener('change', () => updateEndMonths(endMonthSelect.value));
    closeButton.addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', event => {
      if (busy || !deleteConfirm.hidden) event.preventDefault();
      if (!busy && !deleteConfirm.hidden) cancelDelete();
    });
    dialog.addEventListener('close', () => { editing = null; showRecordDetails(null); editorError(); });

    function clearDrop(target) {
      if (!target) return;
      target.classList.remove('roadmap-drop', 'roadmap-drop-after', 'roadmap-drop-invalid');
    }

    function monthAt(cell, x, bounds = cell.getBoundingClientRect()) {
      const offset = Math.floor((x - bounds.left) * cell.colSpan / bounds.width);
      return Number(cell.dataset.month) + Math.max(0, Math.min(cell.colSpan - 1, offset));
    }

    function updateDrop() {
      const {x, y, type, ghost} = drag;
      ghost.style.transform = 'translate(' + Math.max(4,Math.min(x+12,window.innerWidth-125)) + 'px,' +
        (y > 65 ? y-50 : y+12) + 'px)';
      const hit = document.elementFromPoint(x, y);
      const event = type === 'event';
      const element = event ? hit?.closest('td[data-month]') : hit?.closest('tbody[data-activity-id]');
      const drop = element && viewport.contains(element) ? element : null;
      const bounds = drop?.getBoundingClientRect();
      const hoveredMonth = event && drop ? monthAt(drop, x, bounds) : null;
      let month = null, end = null;
      if (hoveredMonth !== null) {
        if (drag.resize === 'start') {
          end = drag.card.endMonth ?? drag.card.month;
          month = Math.min(hoveredMonth, end);
        } else if (drag.resize === 'end') {
          month = drag.card.month;
          end = Math.max(hoveredMonth, month);
        } else {
          month = hoveredMonth - drag.grabOffset;
          end = month + drag.duration;
        }
      }
      const after = !event && drop ? y > (bounds.top + bounds.bottom) / 2 : false;
      if (drop === drag.target && month === drag.month && end === drag.end && after === drag.after) return;
      clearDrop(drag.target);
      drag.target = drop;
      drag.month = month;
      drag.end = end;
      drag.after = after;
      if (event) {
        const invalid = month < 1 || end > lastMonth;
        drag.span.hidden = !drop || invalid;
        ghost.textContent = !drop ? '놓으면 취소' : invalid ? '연도 범위 밖' :
          month + '월' + (end > month ? ' ~ ' + end + '월' : '');
        if (!drop) return;
        if (invalid) {
          drop.classList.add('roadmap-drop-invalid');
          return;
        }
        // Snap to whole months, even inside a cell spanning several columns.
        const view = viewport.getBoundingClientRect();
        const unit = bounds.width / drop.colSpan;
        const row = drag.resize ? drag.button.getBoundingClientRect() : bounds;
        const left = bounds.left + (month - Number(drop.dataset.month)) * unit;
        Object.assign(drag.span.style, {
          left: (left - view.left + viewport.scrollLeft + 4) + 'px',
          top: (row.top - view.top + viewport.scrollTop + (drag.resize ? 0 : 4)) + 'px',
          width: ((end - month + 1) * unit - 8) + 'px',
          height: (row.height - (drag.resize ? 0 : 8)) + 'px',
        });
        return;
      }
      if (drop) {
        drop.classList.add(after ? 'roadmap-drop-after' : 'roadmap-drop');
      }
    }

    function trackEdges() {
      if (!drag?.ghost) return;
      const box = viewport.getBoundingClientRect();
      const {type, x, y} = drag;
      if (type === 'event' && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
        const firstMonthEdge = viewport.querySelector('thead th').getBoundingClientRect().right;
        if (x > box.right - 28) viewport.scrollLeft += 14;
        else if (x < firstMonthEdge + 24) viewport.scrollLeft -= 14;
      }
      if (y > window.innerHeight - 72) window.scrollBy(0, 12);
      else if (y < 65) window.scrollBy(0, -12);
      updateDrop();
      drag.frame = requestAnimationFrame(trackEdges);
    }

    function endDrag(complete) {
      const active = drag;
      drag = null;
      if (!active) return;
      active.button.classList.remove('roadmap-drag-ready');
      if (active.button.hasPointerCapture(active.pointer)) active.button.releasePointerCapture(active.pointer);
      if (active.ghost || !complete) {
        ignoreClick = {button: active.button, until: performance.now() + 400};
      }
      if (!active.ghost) return;
      cancelAnimationFrame(active.frame);
      active.ghost.remove();
      active.span?.remove();
      active.button.classList.remove('roadmap-dragging');
      clearDrop(active.target);
      if (!complete || !active.target || !state) return;
      if (active.type === 'event') {
        const event = active.card;
        const activityId = active.resize ? event.activityId : active.target.closest('tbody').dataset.activityId;
        const month = active.month;
        const endMonth = active.end > month ? active.end : null;
        if (month < 1) {
          status.textContent = '기간이 1월보다 앞서요. 더 뒤의 월로 옮겨 주세요.';
          return;
        }
        if (endMonth > lastMonth) {
          status.textContent = '기간이 12월을 넘어요. 더 앞선 월로 옮겨 주세요.';
          return;
        }
        if (event && (event.activityId !== activityId || event.month !== month || (event.endMonth ?? null) !== endMonth)) {
          void commit({type: 'update-event', id: event.id, title: event.title, activityId, month, endMonth});
        }
      } else {
        const start = state.activities.findIndex(row => row.id === active.id);
        const target = state.activities.findIndex(row => row.id === active.target.dataset.activityId);
        const insertion = target + Number(active.after);
        const position = insertion - Number(insertion > start);
        if (start >= 0 && target >= 0 && position !== start) {
          void commit({type: 'update-activity', id: active.id, name: state.activities[start].name, position});
        }
      }
    }

    root.addEventListener('pointerdown', event => {
      if (drag && drag.pointer !== event.pointerId) {
        endDrag(false);
        return;
      }
      const button = event.target.closest('[data-drag-kind]');
      if (!state || busy || pickingDelete || drag || !button || !event.isPrimary || event.button !== 0) return;
      const {dragKind: type, key: id} = button.dataset;
      ignoreClick = undefined;
      button.setPointerCapture(event.pointerId);
      const card = type === 'event' ? state.events.find(item => item.id === id) : null;
      const resize = event.target.closest('[data-resize]')?.dataset.resize;
      const duration = card?.endMonth > card?.month ? card.endMonth - card.month : 0;
      const sourceCell = button.closest('td[data-month]');
      const grabOffset = duration && sourceCell ? monthAt(sourceCell, event.clientX) - card.month : 0;
      drag = {button, id, type, card, resize, duration, grabOffset,
        startX: event.clientX, startY: event.clientY, pointer: event.pointerId};
    });
    root.addEventListener('pointermove', event => {
      if (!drag || drag.pointer !== event.pointerId) return;
      drag.x = event.clientX;
      drag.y = event.clientY;
      if (!drag.ghost) {
        if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < (event.pointerType === 'touch' ? 9 : 5)) return;
        if (drag.type === 'event') {
          drag.span = dataNode('div', '', 'roadmap-span-preview');
          drag.span.setAttribute('aria-hidden', 'true');
          viewport.append(drag.span);
        }
        drag.ghost = dataNode('div', drag.button.querySelector('.roadmap-item-label').textContent, 'roadmap-drag-preview');
        drag.ghost.setAttribute('aria-hidden', 'true');
        document.body.append(drag.ghost);
        drag.button.classList.add('roadmap-drag-ready');
        drag.button.classList.add('roadmap-dragging');
        drag.frame = requestAnimationFrame(trackEdges);
      }
      if (event.cancelable) event.preventDefault();
      updateDrop();
    });
    root.addEventListener('pointerup', event => {
      if (drag?.pointer !== event.pointerId) return;
      if (drag.ghost) {
        drag.x = event.clientX;
        drag.y = event.clientY;
        updateDrop();
      }
      endDrag(true);
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      root.addEventListener(type, event => { if (drag?.pointer === event.pointerId) endDrag(false); });
    }
    root.addEventListener('contextmenu', event => {
      if (drag?.button.contains(event.target)) event.preventDefault();
    });

    return {
      editFromList(value,year,button) {
        if (busy || dialog.open) return;
        state = value;
        activeYear = year;
        open(button);
      },
      locked() { return busy || !!drag || dialog.open; },
      show(value, year = 2027) {
        activeYear = year;
        state = value;
        render();
      },
      clear() {
        generation += 1;
        endDrag(false);
        selectForDeletion(false);
        if (dialog.open) dialog.close();
        setBusy(false);
        state = viewport = toolbar = editing = attempt = lastTap = undefined;
        input.value = '';
        activitySelect.replaceChildren();
        positionSelect.replaceChildren();
        deletePrompt.textContent = '';
        showRecordDetails(null);
        root.replaceChildren();
      },
    };
  }

  window.PlanBoard = {create, activityTone};
}());
