'use strict';

// 영상의 예시 매물. 외부 URL, 이미지, 실제 AI API와 연결하지 않는다.
const samples = [
    { name: '매물 A', deposit: 1000, rent: 55, fee: 8, area: 23, floor: 3, station: 5, pet: '가능' },
    { name: '매물 B', deposit: 500, rent: 65, fee: 5, area: 25, floor: 2, station: 8, pet: '불가' },
    { name: '매물 C', deposit: 2000, rent: 45, fee: 10, area: 20, floor: 5, station: 12, pet: '확인 필요' }
];
const baseFields = ['보증금', '월세', '관리비', '면적', '층수', '주차'];
const customFields = ['역세권', '반려동물', '채광', '엘리베이터', '보안', '방음'];
const defaultFields = baseFields.slice(0, 5);
const screen = document.querySelector('#screen');
const initialMode = new URLSearchParams(location.search).get('mode') === 'custom' ? 'custom' : 'basic';

function initialState() {
    return {
        mode: initialMode,
        page: 'home',
        listings: [],
        selected: new Set(baseFields.slice(0, 3)),
        priority: '월세',
        rentBudget: '60',
        extraDraft: '',
        extra: [],
        tab: '텍스트',
        progress: 0,
        complete: false,
        timer: null,
        expanded: false
    };
}
const state = initialState();
const money = n => `${n.toLocaleString('ko-KR')}만 원`;
const cost = p => p.rent + p.fee;
// 월세 예산은 관리비를 제외한 월세와 비교한다. 빈 값은 예산 미설정이다.
const budgetValue = () => state.rentBudget.trim() !== '' && Number.isFinite(Number(state.rentBudget)) && Number(state.rentBudget) >= 0 ? Number(state.rentBudget) : null;
const budgetMatch = p => p.rent <= budgetValue();
function budgetRow() {
    if (budgetValue() === null) return '';
    return `<tr><td>월세 예산 (${money(budgetValue())} 이하)</td>${state.listings.map(p => `<td class="${budgetMatch(p) ? 'green' : 'error'}">${budgetMatch(p) ? '충족' : '미충족'}</td>`).join('')}</tr>`;
}
function budgetSummary() {
    if (budgetValue() === null) return '';
    const matched = state.listings.filter(budgetMatch).map(p => p.name);
    const missed = state.listings.filter(p => !budgetMatch(p)).map(p => p.name);
    return `<div class="panel"><h2>월세 예산 비교</h2><p>월세 ${money(budgetValue())} 이하 (관리비 제외)</p><p class="green">충족: ${matched.join(', ') || '없음'}</p><p class="error">미충족: ${missed.join(', ') || '없음'}</p></div>`;
}
const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const button = (label, action, classes = 'primary full', disabled = false) => `<button type="button" class="${classes}" data-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
const heading = (title, subtitle = '') => `<div><h1>${title}</h1>${subtitle ? `<p class="muted">${subtitle}</p>` : ''}</div>`;
const valueOf = (p, field) => ({
    '보증금': money(p.deposit), '월세': money(p.rent), '관리비': money(p.fee),
    '면적': `${p.area}㎡`, '층수': `${p.floor}층`, '역세권': `${p.station}분`, '반려동물': p.pet
})[field] ?? '확인 필요';

// 최우선 조건을 첫 행에 배치한다. 영상의 '방음이 잘되는 집'은 방음 항목으로 매핑한다.
function fieldsForCustom() {
    const fields = [...new Set([...baseFields, ...customFields].filter(f => state.selected.has(f)).concat(state.extra.map(x => x.includes('방음') ? '방음' : x)))];
    return state.priority && fields.includes(state.priority)
        ? [state.priority, ...fields.filter(f => f !== state.priority)] : fields;
}
function comparisonTable(fields, includeBudget = false) {
    return `<div class="table-wrap"><table><thead><tr><th>비교 항목</th>${state.listings.map(p => `<th>${p.name}</th>`).join('')}</tr></thead><tbody>${fields.map(f => `<tr><td>${escapeHTML(f)}</td>${state.listings.map(p => `<td>${escapeHTML(valueOf(p, f))}</td>`).join('')}</tr>`).join('')}${includeBudget ? budgetRow() : ''}</tbody></table></div>`;
}
function chart() {
    const scale = Math.max(80, ...state.listings.map(cost));
    return `<div><h2>월 주거 비용 비교${state.mode === 'custom' ? ' (월세 + 관리비)' : ''}</h2>${state.mode === 'basic' ? '<p class="muted">월세 + 관리비 기준</p>' : ''}${state.listings.map(p => `<div class="chart-row"><span>${p.name}</span><div class="bar"><div class="bar-fill" style="width:${cost(p) / scale * 100}%"></div></div><span>${money(cost(p))}</span></div>`).join('')}</div>`;
}
function updateHeader() {
    const basic = { home: 0, register: 1, processing: 1, basicCompare: 2, basicReport: 3 };
    const custom = { home: 1, register: 2, conditions: 3, extract: 4, customCompare: 5, customReport: 6 };
    const total = state.mode === 'basic' ? 3 : 6;
    const step = (state.mode === 'basic' ? basic : custom)[state.page] ?? 0;
    document.querySelector('#app').classList.toggle('basic', state.mode === 'basic');
    document.querySelector('#step-label').textContent = step ? `STEP ${String(step).padStart(2, '0')} / 0${total}` : 'ZIPIT';
    document.querySelector('#step-progress').style.width = `${step / total * 100}%`;
}
function go(page) {
    state.expanded = false;
    state.page = page;
    render();
    window.scrollTo(0, 0);
}
// 로고를 누르면 진행 중인 타이머와 모든 입력 상태를 초기화한다.
function resetHome() {
    clearInterval(state.timer);
    Object.assign(state, initialState());
    go('home');
}
document.querySelector('#home-button').addEventListener('click', resetHome);

// 기본 비교 화면을 그대로 유지하고 아래에 맞춤 조건을 한 번만 펼친다.
function expandConditions() {
    if (!state.expanded) {
        state.expanded = true;
        state.progress = 100;
        render();
    }
    document.querySelector('#inline-conditions')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function home() {
    return `<div class="hero"><h1>복잡한 매물 정보,<br>한눈에 ZIP!</h1><p>흩어진 매물 정보를 한곳에 모아<br>나에게 맞는 집을 비교해 보세요.</p>${button('매물 비교 시작하기 →', 'start')}</div><div class="feature-grid">${['매물 등록', '매물 비교', 'AI 비교 문서'].map(x => `<div class="panel green">${x}</div>`).join('')}</div>`;
}
function register() {
    const isBasic = state.mode === 'basic';
    const next = samples.find(p => !state.listings.includes(p));
    const tabs = ['텍스트', '이미지', '직접 입력', 'URL'];
    const tabsHTML = `<div class="tabs">${tabs.map(t => `<button type="button" class="${state.tab === t ? 'active' : ''}" data-tab="${t}">${t}</button>`).join('')}</div>`;
    const demoNotice = '<p class="hint">영상 시연 범위: 예시 매물 데이터만 사용합니다. 실제 원본 정보 추출은 미연동 상태입니다.</p>';
    let input;
    if (state.tab !== '텍스트') {
        input = `<div class="panel muted">${state.tab} 입력 방식은 영상에서 실제 처리 동작이 확인되지 않아 이번 시연에서는 구현하지 않았습니다.</div>`;
    } else if (isBasic) {
        input = `<textarea readonly aria-label="매물 설명 예시 입력 영역" placeholder="매물 설명을 복사하여 붙여넣어 주세요."></textarea>${button('＋ 예시 매물 추가', 'add', 'secondary full', !next)}`;
    } else {
        const shown = next ?? samples[2];
        input = `<div class="panel row"><div class="grow"><p>보증금 ${money(shown.deposit)} / 월세 ${money(shown.rent)} / 관리비 ${money(shown.fee)}</p><p class="muted">반려동물 ${shown.pet === '확인 필요' ? '미기재' : shown.pet} · 역 도보 ${shown.station}분</p></div>${button('매물 추가', 'add', 'primary', !next)}</div>`;
    }
    const list = state.listings.map(p => `<div class="panel row"><strong class="${isBasic ? '' : 'green'}">${p.name}</strong><span class="grow ${isBasic ? '' : 'muted'}">${isBasic ? `보증금 ${money(p.deposit)} · 월세 ${money(p.rent)}` : '매물 자료 등록 완료'}</span>${isBasic ? `<button type="button" data-remove="${p.name}">삭제</button>` : ''}</div>`).join('');
    return `${heading('비교할 매물을 등록해 주세요', isBasic ? '찾아둔 매물 정보를 원하는 방식으로 등록해 주세요.' : '부동산 앱에서 찾은 매물 정보를 가져오세요.')}${tabsHTML}${input}<h2>등록한 매물 ${isBasic ? `${state.listings.length}개` : `(${state.listings.length}개)`}</h2><div class="list">${list || (isBasic ? '<div class="panel muted">아직 등록한 매물이 없어요.</div>' : '')}</div>${button(isBasic ? '등록 완료 및 매물 비교하기' : '등록 완료 및 다음 단계', 'registered', 'primary full end', state.listings.length !== 3)}${demoNotice}<p class="hint">시연을 위해 예시 매물 3개를 등록해 주세요.</p>`;
}

// 실제 AI 작업이 아닌 타이머 기반 진행 상태. 조건 클릭은 이 타이머를 재시작하지 않는다.
function beginProcessing() {
    clearInterval(state.timer);
    state.progress = 0;
    go(state.mode === 'basic' ? 'processing' : 'conditions');
    state.timer = setInterval(() => {
        state.progress = Math.min(100, state.progress + 5);
        paintProgress();
        if (state.progress === 100) {
            clearInterval(state.timer);
            state.timer = null;
            if (state.page === 'processing') go('basicCompare');
        }
    }, 180);
}
function statusPanel() {
    return `<div class="panel" id="processing-status" role="status"></div>`;
}
function paintProgress() {
    const el = document.querySelector('#processing-status');
    const next = document.querySelector('[data-action="conditionsDone"]');
    if (next) next.disabled = state.progress < 100;
    if (!el) return;
    if (state.expanded && state.progress === 100) {
        el.innerHTML = '<p>✓ 기존 매물 정보 정리 완료</p>';
        return;
    }
    const count = state.progress / 100 * state.listings.length;
    el.innerHTML = `<h3>${state.progress === 100 ? 'AI 매물 정보 정리 완료' : 'AI가 매물 정보를 정리하고 있어요'}</h3>${state.listings.map((p, i) => `<div class="status-row"><span>${p.name}</span><span class="${count >= i + 1 ? 'green' : 'muted'}">${count >= i + 1 ? '정리 완료' : count >= i ? '정보 추출 중' : '처리 대기'}</span></div>`).join('')}<div class="bar"><div class="bar-fill" style="width:${state.progress}%"></div></div><p class="hint">${state.progress === 100 ? '기존에 정리한 매물 정보를 재사용합니다.' : state.page === 'conditions' ? '정보를 정리하는 동안 비교 조건을 설정해 주세요.' : '정보 정리가 완료되면 아래에 비교표가 자동으로 표시돼요.'} (시연)</p>`;
}
function processing() {
    return `${heading('비교할 매물을 등록해 주세요', '찾아둔 매물 정보를 정리하고 있어요.')}${statusPanel()}`;
}
function basicCompare() {
    return `${heading('매물 비교 결과', `등록한 매물 ${state.listings.length}개의 정보를 비교했어요.`)}<div class="panel">✓ AI 정보 추출 및 표준화 완료 · 매물 A · B · C 정리 완료 (시연)</div><h2>기본 매물 비교표</h2>${comparisonTable(defaultFields)}<p class="hint">원본에서 확인할 수 없는 정보는 '확인 필요'로 표시했어요.</p>${chart()}<span class="green">ZIPIT AI</span>${heading('현재 비교 결과에 만족하시나요?', '나에게 중요한 조건을 추가해서 매물 정보를 조금 더 구체적으로 비교해 볼까요?')}${button('네, 현재 결과로 진행할게요', 'basicReport')}${button('아니요, 조금 더 비교하고 싶어요', 'more', 'secondary full')}${state.expanded ? `<section class="inline-conditions" id="inline-conditions" aria-label="맞춤형 비교 조건 설정">${conditions()}</section>` : ''}`;
}
function conditions() {
    const choices = fields => `<div class="choices">${fields.map(f => `<button type="button" class="choice ${state.selected.has(f) ? 'active' : ''}" data-field="${f}" aria-pressed="${state.selected.has(f)}">${state.selected.has(f) ? '✓ ' : ''}${f}</button>`).join('')}</div>`;
    const available = [...new Set([...state.selected, ...state.extra.map(x => x.includes('방음') ? '방음' : x)])];
    if (!available.includes(state.priority)) state.priority = available[0] ?? '';
    return `${heading('어떤 조건이 중요하세요?', '나에게 중요한 조건을 선택하면 맞춤형 비교표를 만들어 드려요.')}
        ${state.expanded ? '' : statusPanel()}
        <div><h3>기본 비교 조건</h3>${choices(baseFields)}</div>
        <div><h3>개인 맞춤형 비교 조건</h3>${choices(customFields)}</div>
        <form id="extra-form" class="condition-input">
            <label for="extra-input">원하는 조건 직접 입력</label>
            <input id="extra-input" maxlength="80" placeholder="예: 분리형 주방" value="${escapeHTML(state.extraDraft)}">
            <button type="submit" class="secondary full">추가</button>
        </form>
        ${state.extra.length ? `<p class="green">추가 조건: ${state.extra.map(escapeHTML).join(', ')}</p>` : ''}
        <div class="condition-input">
            <label for="rent-budget">월세 예산</label>
            <div class="budget-input">
                <input id="rent-budget" type="number" min="0" step="any" inputmode="decimal" placeholder="60" value="${escapeHTML(state.rentBudget)}" aria-describedby="budget-help">
                <span>만 원 이하</span>
            </div>
            <p id="budget-help" class="hint">관리비 제외 · 비워 두면 예산 미설정</p>
            <p id="budget-error" class="error hint" role="alert" hidden>0 이상의 숫자를 입력해 주세요.</p>
        </div>
        <div class="condition-input">
            <label for="priority">가장 중요한 비교 조건</label>
            <select id="priority">${available.length ? available.map(f => `<option value="${escapeHTML(f)}" ${f === state.priority ? 'selected' : ''}>${escapeHTML(f)}</option>`).join('') : '<option value="">선택 없음</option>'}</select>
        </div>
        ${state.expanded ? `${statusPanel()}<p class="hint">이미 정리된 정보를 활용하여 선택한 조건을 다시 비교해요.</p>` : ''}
        ${button('비교 조건 설정 완료', 'conditionsDone', 'primary full end', state.progress < 100)}`;
}
function extract() {
    return `${heading('AI 정보 추출 결과', '정리된 매물 정보와 누락 항목을 확인하세요.')}${comparisonTable(fieldsForCustom(), true)}<p class="muted">원문에 없는 정보는 확인 필요로 표시했어요.</p>${button('매물 비교 시작 →', 'customCompare', 'primary full end')}`;
}
function customCompare() {
    return `${heading('나만의 매물 비교표', `최우선 비교 조건: ${escapeHTML(state.priority || '선택 없음')}`)}${comparisonTable(fieldsForCustom(), true)}${budgetSummary()}${chart()}${button('AI 비교 문서 생성 →', 'customReport', 'primary full end')}`;
}
function basicReport() {
    return `<span class="green">ZIPIT AI 비교 문서 · 생성 완료 (시연)</span>${heading('주거 매물 종합 비교 리포트')}<h2>01. 종합 비교 결과</h2><p>매물 C는 월 주거 비용이 가장 낮으며,<br>매물 B는 초기 보증금 부담이 가장 적어요.</p><h2>02. 최종 매물 비교표</h2>${comparisonTable(defaultFields)}<h2>03. 매물별 장단점</h2><div class="list"><div class="panel">매물 A · 매물 B보다 낮은 월 주거 비용 / 높은 보증금</div><div class="panel">매물 B · 가장 낮은 보증금 / 가장 높은 월 주거 비용</div><div class="panel">매물 C · 가장 낮은 월 주거 비용 / 가장 높은 보증금</div></div><h2>04. 추가 확인 사항</h2><p>선택한 비교 항목 중 누락된 정보가 없어요.</p>${button(state.complete ? '✓ 비교 완료' : '비교 완료', 'finish', 'primary full', state.complete)}${button('비교 결과 다시 보기', 'backBasic', 'secondary full')}`;
}
function customReport() {
    const fields = fieldsForCustom();
    const pet = fields.includes('반려동물');
    // 영상에 있는 반려동물 시나리오 문장과 그 외 선택의 규칙 기반 요약을 구분한다.
    const summary = pet ? '반려동물 허용이 확인된 매물은 A이며, C는 추가 확인이 필요해요.' : '매물 C는 월 주거 비용이 가장 낮으며, 매물 B는 초기 보증금 부담이 가장 적어요.';
    const missing = fields.filter(f => state.listings.some(p => valueOf(p, f) === '확인 필요'));
    const checks = [...new Set([...missing.filter(f => f !== '반려동물'), ... (missing.includes('반려동물') ? ['반려동물'] : [])])];
    const cardText = pet ? [['반려동물 가능 · 역 도보 5분', '월 주거 비용 63만 원'], ['보증금이 가장 낮음', '반려동물 불가 · 월 70만 원'], ['월 주거 비용 55만 원', '반려동물 가능 여부 확인 필요']] : [['매물 B보다 낮은 월 주거 비용', '월 주거 비용 63만 원'], ['보증금이 가장 낮음', '월 주거 비용 70만 원'], ['월 주거 비용이 가장 낮음', '월 주거 비용 55만 원']];
    return `${heading('AI 비교 문서', '개인 맞춤형 주거 매물 비교 리포트')}<div class="panel soft"><h2 class="green">종합 비교 결과</h2><p>${summary}</p></div>${budgetSummary()}<div class="list">${state.listings.map((p,i) => `<div class="panel report-card"><strong class="green">${p.name}</strong><div><p>${cardText[i][0]}</p><p class="muted">${cardText[i][1]}</p></div></div>`).join('')}</div><p class="muted">계약 전 확인: ${checks.length ? escapeHTML(checks.join(' 및 ')) + ' 관련 조건' : '선택한 비교 항목 중 누락된 정보가 없어요.'}</p><p class="hint">사전 정의 문구 및 조건 기반 시연 결과 (실제 AI 미연동)</p>${button(state.complete ? '비교 완료 ✓' : '비교 완료', 'finish', 'primary full end', state.complete)}`;
}
function render() {
    updateHeader();
    const views = { home, register, processing, basicCompare, conditions, extract, customCompare, basicReport, customReport };
    screen.innerHTML = views[state.page]();
    if (state.page === 'processing' || state.page === 'conditions' || state.expanded) paintProgress();
}
screen.addEventListener('click', event => {
    const el = event.target.closest('button');
    if (!el || el.disabled) return;
    if (el.dataset.tab) { state.tab = el.dataset.tab; render(); return; }
    if (el.dataset.remove) { state.listings = state.listings.filter(p => p.name !== el.dataset.remove); render(); return; }
    if (el.dataset.field) {
        const f = el.dataset.field;
        if (state.selected.has(f)) state.selected.delete(f); else state.selected.add(f);
        render();
        return;
    }
    switch (el.dataset.action) {
        case 'start': go('register'); break;
        case 'add': {
            const next = samples.find(p => !state.listings.includes(p));
            if (next) state.listings.push(next);
            state.listings.sort((a,b) => a.name.localeCompare(b.name));
            render(); break;
        }
        case 'registered': if (state.listings.length === 3) beginProcessing(); break;
        case 'more': expandConditions(); break;
        case 'conditionsDone': {
            const input = document.querySelector('#rent-budget');
            if (input && (!input.validity.valid || (input.value !== '' && budgetValue() === null))) {
                document.querySelector('#budget-error').hidden = false;
                input.focus();
                return;
            }
            if (state.progress === 100) {
                state.mode = 'custom';
                go('extract');
            }
            break;
        }
        case 'customCompare': go('customCompare'); break;
        case 'basicReport': state.complete = false; go('basicReport'); break;
        case 'customReport': state.complete = false; go('customReport'); break;
        case 'finish': state.complete = true; render(); break;
        case 'backBasic': go('basicCompare'); break;
    }
});
screen.addEventListener('input', event => {
    if (event.target.id === 'extra-input') state.extraDraft = event.target.value;
    if (event.target.id === 'rent-budget') {
        state.rentBudget = event.target.value;
        document.querySelector('#budget-error').hidden = event.target.validity.valid;
    }
});
screen.addEventListener('change', event => {
    if (event.target.id === 'priority') state.priority = event.target.value;
});
screen.addEventListener('submit', event => {
    if (event.target.id !== 'extra-form') return;
    event.preventDefault();
    const text = document.querySelector('#extra-input').value.trim();
    if (!text) return;
    if (!state.extra.includes(text)) state.extra.push(text);
    state.extraDraft = '';
    render();
});
render();
