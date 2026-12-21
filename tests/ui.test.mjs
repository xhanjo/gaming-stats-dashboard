import test from 'node:test';
import assert from 'node:assert/strict';
import { initSearchBar } from '../frontend/src/components/searchBar.js';
import { renderActivityTab } from '../frontend/src/components/activityTab.js';
import { renderSummaryTab } from '../frontend/src/components/summaryTab.js';
import { renderAnalyticsTab } from '../frontend/src/components/analyticsTab.js';
import { renderMapsTab } from '../frontend/src/components/mapsTab.js';
import { store } from '../frontend/src/state/store.js';

const elements = {};
const element = () => ({ dataset: {}, classList: {remove(){}, add(){}}, addEventListener(){}, appendChild(){} });
globalThis.document = {getElementById: id => elements[id] ??= element(), createElement: element};

for (const order of ['AB','BA','B-errorA']) {
    test('latest search wins '+order, async () => {
        const requests = [];
        globalThis.fetch = (url, options) => new Promise((resolve,reject) => {
            requests.push({url, signal: options.signal, reject, respond: nickname =>
                resolve({ok:true,json:async()=>({nickname,games:{cs2:{}}})})});
        });
        const rendered = [];
        const {handleSearch} = initSearchBar(data => rendered.push(data.nickname));
        const a = handleSearch('A',200,true);
        const b = handleSearch('B');
        assert.equal(requests[0].signal.aborted,true);
        assert.equal(requests[1].url,'/api/player/B?limit=30');
        if(order==='AB'){
            requests[0].respond('A');
            await a;
            assert.equal(store.getState().isLoading,true);
        }
        requests[1].respond('B');
        await b;
        if(order==='BA') requests[0].respond('A');
        if(order==='B-errorA') requests[0].reject(Error());
        await a;
        assert.deepEqual(rendered,['B']);
        assert.equal(store.getState().errorMessage,null);
    });
}
test('empty profile clears old values',()=>{
    const ids=['paMatches','matchResults','playerKD','predictedEloText','winConditionsContainer'];
    for(const id of ids) document.getElementById(id).textContent='42';
    for(const render of [renderActivityTab,renderAnalyticsTab,renderSummaryTab]) render({});
    for(const id of ids) assert.notEqual(elements[id].textContent,'42');
});
test('empty groups and percentage points',()=>{
    renderAnalyticsTab({recent_form:{analytics:{win_conditions:{sample_size:20,baseline_win_rate:50,high_adr:{total_matches:0},high_kd:{total_matches:10,win_rate:60}}}}});
    assert.match(elements.winConditionsContainer.innerHTML,/Недостатньо даних/);
    assert.match(elements.winConditionsContainer.innerHTML,/\+10 в\. п\./);
});

test('map order is stable across FACEIT refreshes', () => {
    const segments = ['Mirage','Nuke','Ancient'].map(label => ({
        type: 'Map', mode: '5v5', label, stats: {Matches: label === 'Nuke' ? '100' : '9'},
    }));
    renderMapsTab({stats:{segments}});
    const html = elements.mapStatsContainer.innerHTML;
    assert.ok(html.indexOf('nuke.png') < html.indexOf('ancient.png'));
    assert.ok(html.indexOf('ancient.png') < html.indexOf('mirage.png'));
    assert.equal(segments[0].label, 'Mirage');
    renderMapsTab({stats:{segments:[...segments].reverse()}});
    assert.equal(elements.mapStatsContainer.innerHTML, html);
});

test('K/D requires both counts and positive deaths', async () => {
    const {matchKD} = await import('../frontend/src/utils/stats.js');
    for (const [Kills, Deaths] of [['12','0'],['0',0],['','3'],['5',null],['5','2x'],[-1,2]]) {
        assert.equal(matchKD({Kills, Deaths}), null);
    }
    assert.equal(matchKD({Kills:'0',Deaths:'3'}),0);
    assert.equal(matchKD({Kills:'12',Deaths:'8'}),1.5);
});

test('home invalidates pending searches even if fetch ignores abort', async () => {
    for (const deep of [true,false]) {
        let respond, signal;
        globalThis.fetch = (_, options) => new Promise(resolve => {
            signal = options.signal;
            respond = resolve;
        });
        const rendered = [];
        const {handleSearch, cancelSearch} = initSearchBar(data => rendered.push(data));
        const pending = handleSearch('late', deep ? 200 : 30, deep);
        cancelSearch();
        assert.ok(signal.aborted);
        respond({ok:true,json:async()=>({nickname:'late',games:{cs2:{}}})});
        await pending;
        assert.deepEqual(rendered,[]);
        assert.equal(elements.nicknameInput.disabled,false);
        assert.equal(elements.deepScanBtn.disabled,false);
        assert.equal(store.getState().errorMessage,null);
    }
});

test('invalid stored history is ignored and valid names survive', () => {
    try {
        for (const raw of ['{}','null','[1,null,"","  "]','invalid']) {
            globalThis.localStorage = {getItem:()=>raw};
            assert.deepEqual(store.loadHistory(),[]);
        }
        globalThis.localStorage = {getItem:()=>'["Demo",42]'};
        assert.deepEqual(store.loadHistory(),['Demo']);
    } finally {
        delete globalThis.localStorage;
    }
});

test('metric summaries preserve missing values and aggregate K/D by deaths', async () => {
    const {summarizeMetric, percentage, matchResult} = await import('../frontend/src/utils/stats.js');
    const matches = [
        {Kills:'10', Deaths:'5', ADR:'80', HeadshotsPc:'20'},
        {Kills:'10', Deaths:'15', ADR:'0', 'Headshots %':'0'},
        {Kills:'12', Deaths:'0', ADR:''},
    ];
    const kd = summarizeMetric(matches,'kd');
    assert.deepEqual(kd.points,[2,2/3,null]);
    assert.equal(kd.average,'1.00');
    assert.equal(kd.low,'0.67');
    assert.equal(summarizeMetric(matches,'adr').average,'40.0');
    assert.equal(summarizeMetric(matches,'hs').average,'10%');
    assert.equal(summarizeMetric(matches,'kr').high,'—');
    assert.equal(percentage('50%'),'50%');
    assert.equal(percentage(0),'0%');
    assert.equal(matchResult('').label,'—');
});

test('text and quoted attribute values are escaped', async () => {
    const {escapeHtml} = await import('../frontend/src/utils/dom.js');
    assert.equal(escapeHtml(`<&>"'`),'&lt;&amp;&gt;&quot;&#39;');
});

test('match filters combine, keep nulls last and preserve API order', async () => {
    const { filterMatches } = await import('../frontend/src/components/matchesTab.js');
    const a = {map:'de_nuke',Result:'1',Kills:'10',Deaths:'5',ADR:'0','Headshots %':'70'};
    const b = {map:'de_nuke',Result:'0',Kills:'3',Deaths:'4',ADR:'90','Headshots %':'40'};
    const c = {map:'de_mirage',Result:'1',Kills:'1',Deaths:'0'};
    const rows = [c,a,b];
    assert.deepEqual(filterMatches(rows,'nuke','1',''),[a]);
    assert.deepEqual(filterMatches(rows,'mirage','0',''),[]);
    assert.deepEqual(filterMatches(rows,'','','kd-asc'),[b,a,c]);
    assert.deepEqual(filterMatches(rows,'','','adr-desc'),[b,a,c]);
    assert.deepEqual(filterMatches(rows,'','','hs-desc'),[a,b,c]);
    assert.deepEqual(rows,[c,a,b]);
});

test('score shows the player first when the result is known', async () => {
    const {scoreText} = await import('../frontend/src/utils/stats.js');
    assert.equal(scoreText('4 / 13','1'),'13:4');
    assert.equal(scoreText('13 / 11','0'),'11:13');
    assert.equal(scoreText('16:14','1'),'16:14');
    assert.equal(scoreText('9 / 13','0'),'9:13');
    assert.equal(scoreText('0 / 13',''),'0:13');
    assert.equal(scoreText('', '1'),'—');
});
