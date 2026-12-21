import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:9090';
const server = spawn(process.platform === 'win32' ? './demo-test.exe' : './demo-test', ['-demo'],
    { windowsHide: true, env: {...process.env,PORT:'9090'}, stdio:'inherit' });
let browser;
try {
    for (let i=0;i<50;i++){
        if(server.exitCode!==null) throw Error('Demo server failed to start');
        try { if((await fetch(origin)).ok) break; } catch {}
        await delay(100);
    }
    const local = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    browser = await chromium.launch({headless:true,executablePath:existsSync(local)?local:undefined});
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    page.on('console', msg=>{if(msg.type()==='error') errors.push(msg.text())});
    await page.route('**/*',route=>{
        const url = new URL(route.request().url());
        if(url.origin===origin) return route.continue();
        errors.push(url.origin);
        return route.abort();
    });
    await page.goto(origin);
    await page.getByText('Демонстраційні дані',{exact:true}).waitFor();
    assert.equal(await page.textContent('#paMatches'),'30');
    assert.doesNotMatch(await page.textContent('#matchHistoryTableBody'),/Режим невідомий/);
    for(const tab of ['matches','maps','activity','analytics','summary']){
        await page.click('#btn-tab-'+tab);
        await page.locator('#tab-'+tab).waitFor();
        assert.equal(await page.locator('[id^="tab-"]:visible').count(),1);
    }
    await page.press('#btn-tab-summary','ArrowRight');
    assert.equal(await page.getAttribute('#btn-tab-matches','aria-selected'),'true');
    await page.press('#btn-tab-matches','Home');
    await page.locator('#tab-summary .info').last().click();
    await page.waitForSelector('#helpDialog[open]');
    await page.keyboard.press('Escape');
    await page.click('#trendChart');
    await page.waitForSelector('#matchDialog[open]');
    assert.equal(await page.locator('#matchDetails dd').count(),9);
    assert.equal(await page.isVisible('#matchRoom'),false);
    await page.keyboard.press('Escape');
    await page.press('#trendChart','ArrowLeft');
    await page.press('#trendChart','Enter');
    await page.waitForSelector('#matchDialog[open]');
    await page.keyboard.press('Escape');
    // Isolate clipboard tests from the system clipboard.
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        writeText:async text=>{ window.copied = text; }
    }}));
    await page.click('#copyProfile');
    assert.equal(await page.evaluate(()=>window.copied),page.url());
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
    await page.click('#copyProfile');
    assert.equal(await page.inputValue('#shareUrl'),page.url());

    for (const metric of ['kr','hs','adr','kd']) {
        await page.click('#btn-'+metric);
        assert.equal(await page.textContent('#panelCurrentVal'),await page.textContent('#player'+metric.toUpperCase()));
        await page.hover('#performanceChart');
        await page.locator('#performance-chart-tooltip').filter({hasText:metric.toUpperCase()}).waitFor();
        assert.equal(await page.evaluate(()=>Object.keys(Chart.instances).length),8);
    }
    await page.click('#deepScanBtn');
    await page.waitForFunction(()=>document.querySelector('#paMatches').textContent==='200');
    assert.equal(await page.textContent('#predictedEloText'),'1550');
    assert.equal(await page.locator('#matchResults > div').count(),30);
    await page.click('#btn-tab-analytics');
    assert.equal(await page.locator('#performance-chart-tooltip').count(),0);
    // Use Chart.js to select precise points even in a dense 200-match series.
    const selectPoint = (id, datasetIndex, index) => page.evaluate(([id,datasetIndex,index])=>{
        const chart = Chart.getChart(id);
        chart.tooltip.setActiveElements([{datasetIndex,index}],{x:100,y:100});
        chart.update('none');
    },[id,datasetIndex,index]);
    await selectPoint('clusterChart',1,0);
    assert.match(await page.textContent('#cluster-html-tooltip'),/Кластер/);
    await selectPoint('eloPredictionChart',0,98);
    assert.match(await page.textContent('#elo-html-tooltip'),/Оцінка Elo/);
    await selectPoint('eloPredictionChart',3,109);
    assert.match(await page.textContent('#elo-html-tooltip'),/Матч \+10[\s\S]*1550 Elo/);
    assert.equal(await page.locator('#eloMode, #eloPeriod').count(),0);
    assert.equal(await page.textContent('#eloTrendText'),'+50 Elo');
    const series = await page.evaluate(()=>{
        const chart = Chart.getChart('eloPredictionChart');
        const {right,width} = chart.chartArea;
        return {
            history:chart.data.datasets[0].data.slice(0,-10),
            path:chart.data.datasets[3].data.slice(-11),
            share:(right-chart.scales.x.getPixelForValue(99))/width
        };
    });
    assert.equal(series.history.length,100);
    assert.ok(series.share >= 0.299 && series.share <= 0.301);
    assert.equal(series.path.at(-1),1550);
    series.path.slice(1).forEach((v,i)=>assert.equal(Math.abs(v-series.path[i]),25));
    assert.equal(await page.textContent('#paMatches'),'200');
    await page.click('#btn-tab-matches');
    await page.selectOption('#mapFilter','mirage');
    await page.selectOption('#resultFilter','1');
    await page.selectOption('#matchSort','adr-desc');
    const rows = await page.locator('#matchHistoryTableBody tr').allInnerTexts();
    assert.ok(rows.length && rows.every(row=>/mirage/i.test(row) && row.includes('W')));
    await page.locator('[data-match]').first().click();
    assert.equal(await page.isVisible('#matchDialog'),false);
    assert.equal(await page.locator('.match-extra dd').count(),9);
    assert.equal(await page.locator('.match-extra dd').first().textContent(),
        (await page.locator('#matchHistoryTableBody tr:first-child td:nth-child(4)').innerText()).split(' / ')[0]);
    await page.locator('[data-match]').first().press('Enter');
    assert.equal(await page.locator('.match-extra').count(),0);
    assert.equal(await page.locator('#tab-maps .info').count(),0);
    assert.doesNotMatch(await page.textContent('#tab-maps h3'),/5v5/i);
    await page.click('#resetMatches');
    assert.equal(await page.textContent('#matchCount'),'20 із 200');
    const firstRow = await page.locator('#matchHistoryTableBody tr').first().elementHandle();
    await page.click('#loadMoreMatchesBtn');
    assert.ok(await firstRow.evaluate(row=>row.isConnected));
    assert.equal(await page.locator('#matchHistoryTableBody tr').count(),40);
    assert.equal(await page.textContent('#matchCount'),'40 із 200');
    await page.fill('#nicknameInput','empty');
    await page.click('#searchBtn');
    await page.waitForFunction(()=>document.querySelector('#paMatches').textContent==='—');
    assert.equal(await page.textContent('#paMatches'),'—');
    assert.equal(await page.textContent('#predictedEloText'),'—');
    assert.equal(await page.evaluate(()=>Object.keys(Chart.instances).length),0);
    assert.equal(await page.locator('[id$="-tooltip"]').count(),0);
    assert.equal(new URL(page.url()).searchParams.get('player'),'empty');
    await page.click('.remove-history[data-name="Demo"]');
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.cs2_search_history)),['empty']);
    await page.route('**/api/player/cached?*', async route=>{
        const response = await route.fetch();
        const json = await response.json();
        json.recent_form.match_history[0].elo_observation = {elo:1500,observed_at:1700000000};
        json.archive_form = structuredClone(json.recent_form);
        const history = json.archive_form.match_history;
        history.push({...history[0], map:'de_cache', 'Match Id':'demo-cache'});
        json.report.source = 'fallback';
        json.report.partial = true;
        json.report.found = 0;
        json.report.processed = 0;
        await route.fulfill({response,json});
    });
    await page.fill('#nicknameInput','cached');
    await page.click('#searchBtn');
    await page.getByText(/Показано збережені дані/).waitFor();
    await page.click('#btn-tab-matches');
    assert.equal(await page.textContent('#matchCount'),'20 із 30');
    assert.doesNotMatch(await page.textContent('#matchHistoryTableBody'), /Знімок FACEIT|1500 Elo/);
    assert.match(await page.textContent('#mapFilter option[value="cache"]'),/архів/);
    await page.selectOption('#mapFilter','cache');
    assert.equal(await page.getAttribute('#archiveScope','aria-pressed'),'true');
    assert.equal(await page.textContent('#matchCount'),'1 із 1 · у вибірці 31');
    assert.match(await page.textContent('#matchHistoryTableBody'),/cache/i);
    await page.click('[data-match]');
    await page.click('#recentScope');
    assert.equal(await page.locator('.match-extra').count(),0);
    assert.equal(await page.inputValue('#mapFilter'),'');
    assert.equal(await page.textContent('#matchCount'),'20 із 30');
    await page.click('#archiveScope');
    assert.equal(await page.textContent('#matchCount'),'20 із 31');
    await page.evaluate(()=>localStorage.setItem('cs2_search_history','{}'));
    await page.route('**/maps/unlisted.png', r=>r.fulfill({status:200, contentType:'image/png', body:'invalid'}));
    await page.route('**/api/player/edge?*', async route=>{
        const response = await route.fetch();
        const json = await response.json();
        json.stats.segments = [
            {type:'Map',mode:'2v2',label:'de_train'},
            {type:'Other',mode:'5v5',label:'de_nuke'},
            {type:'Map',mode:'5v5',label:'de_mirage',stats:{Matches:'12'}},
            {type:'map',mode:'5V5',label:'de_ancient',stats:{Matches:'1','Win Rate %':'0'}}
        ];
        const matches = json.recent_form.match_history;
        Object.assign(matches[0],{Kills:'12',Deaths:'0'});
        for (const m of matches) m.map = 'de_unlisted';
        await route.fulfill({response,json});
    });
    // A failed lookup must not leave a link to a different player.
    await page.route('**/api/player/noCS2?*', route=>route.fulfill({json:{games:{}}}));
    await page.fill('#nicknameInput','noCS2');
    await page.click('#searchBtn');
    await page.waitForSelector('#errorMessage');
    assert.equal(new URL(page.url()).searchParams.has('player'),false);
    assert.equal(await page.isVisible('#appFooter'),false);
    assert.equal(await page.isVisible('#playerCard'),false);
    assert.equal(await page.inputValue('#nicknameInput'),'noCS2');
    assert.equal(await page.evaluate(()=>Object.keys(Chart.instances).length),0);
    await page.fill('#nicknameInput','Demo');
    await page.press('#nicknameInput','Enter');
    await page.waitForSelector('#playerCard');
    assert.equal(await page.isVisible('#errorMessage'),false);
    assert.equal(new URL(page.url()).searchParams.get('player'),'Demo');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(origin+'/?player=edge');
    await page.waitForSelector('#playerCard');
    assert.equal(await page.evaluate(()=>Chart.getChart('trendChart').options.animation),false);
    assert.equal(await page.textContent('#matchHistoryTableBody tr:first-child td:nth-child(5)'), '—');
    assert.equal(await page.evaluate(()=>Chart.getChart('trendChart').data.datasets[0].data.at(-1)),null);
    const cards = page.locator('#mapStatsContainer > div');
    assert.equal(await cards.count(),2);
    assert.match(await cards.first().textContent(),/mirage[\s\S]*Вінрейт\s*—/);
    assert.match(await cards.last().textContent(),/ancient[\s\S]*Вінрейт\s*0%/);

    for (const width of [320,360,390,430,1280]) {
        await page.setViewportSize({width,height:820});
        await page.waitForFunction(()=>document.documentElement.scrollWidth <= innerWidth);
        const chart = page.locator('#trendChart');
        await chart.scrollIntoViewIfNeeded();
        const box = await chart.boundingBox();
        await chart.hover({position:{x:Math.floor(box.width*0.45),y:30}});
        await page.waitForFunction(()=>{
            const el = document.getElementById('chartjs-tooltip');
            const img = el?.querySelector('img');
            return el?.style.opacity==='1' && img?.src.endsWith('/unknown.svg') && img.naturalWidth>0;
        });
        const tip = await page.locator('#chartjs-tooltip').boundingBox();
        assert.ok(tip.x>=0 && tip.x+tip.width<=width, 'Tooltip width at '+width);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.mouse.move(0,0);
    }

    let release;
    const hold = new Promise(resolve=>{release=resolve});
    await page.route('**/api/player/slow?*', async route=>{await hold; await route.continue()});
    const scanPattern = '**/api/player/*?limit=200';
    await page.route(scanPattern, async route=>{await hold; await route.continue()});
    await page.click('#deepScanBtn');
    await page.click('#cancelScan');
    assert.equal(await page.isVisible('#scanStatus'),false);
    assert.equal(await page.isEnabled('#deepScanBtn'),true);
    await page.fill('#nicknameInput','slow');
    const started = page.waitForRequest('**/api/player/slow?*');
    await page.click('#searchBtn');
    await started;
    await page.click('h1');
    release();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.isVisible('#playerCard'),false);
    assert.equal(await page.inputValue('#nicknameInput'),'');
    assert.equal(new URL(page.url()).searchParams.has('player'),false);
    assert.equal(await page.isEnabled('#nicknameInput'),true);
    assert.deepEqual(errors,[]);
    console.log('Offline demo: 5 tabs, 30/200, pagination, empty profile OK');
} finally {
    await browser?.close();
    server.kill();
}
