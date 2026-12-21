import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { verifyAnalytics } from './verifyAnalytics.mjs';

const [origin, player, minimum, phase] = process.argv.slice(2);
const local = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({executablePath:existsSync(local) ? local : undefined});
try {
    const page = await browser.newPage({reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    for (const limit of [30,200]) {
        const received = page.waitForResponse(r => r.url().startsWith(origin+'/api/player/'), {timeout:60000});
        if (limit === 30) await page.goto(origin+'/?player='+encodeURIComponent(player));
        else await page.click('#deepScanBtn');
        const response = await received;
        assert.equal(response.status(),200);
        const data = await response.json();
        await page.waitForSelector('#playerCard #deepScanBtn:enabled');
        assert.ok(['cache','faceit'].includes(data.report.source));
        if (phase === 'restart') assert.equal(data.report.source,'cache');
        assert.equal(data.report.partial,false);
        assert.equal(data.report.stats_unavailable,false);
        const full = data.archive_form;
        const archive = full.match_history;
        const n = archive.length;
        assert.ok(n >= Number(minimum));
        assert.equal(new Set(archive.map(m=>m['Match Id'])).size,n);
        assert.deepEqual(data.recent_form.match_history, archive.slice(0,limit));
        verifyAnalytics(full, data.games.cs2.faceit_elo);
        assert.equal(await page.textContent('#paMatches'),String(n));
        const calendar = await page.locator('#heatmapMonthsWrapper [title]').evaluateAll(cells =>
            cells.reduce((sum,cell)=>sum+Number(cell.title.match(/зіграно (\d+)/)?.[1] ?? 0),0));
        assert.equal(calendar,n);
        assert.equal(await page.locator('#matchResults > div').count(),30);
        const maps = Object.groupBy(archive, m=>m.map.replace(/^de_/,''));
        const a = full.analytics;
        console.log(phase,limit,data.report.source,{n,calendar,elo:data.games.cs2.faceit_elo,
            wins:full.activity.total_wins,adr:full.avg_adr,role:a.playstyle.role,style:a.playstyle.style_matches,
            stability:a.stability.score,standard:a.elo_scenarios.final_expected,premium:a.premium_elo_scenarios.final_expected,
            snapshots:archive.filter(m=>m.elo_observation).length,maps:Object.fromEntries(Object.entries(maps).map(([k,v])=>[k,v.length]))});
        await page.click('#btn-tab-matches');
        assert.equal(await page.textContent('#matchCount'),'20 із '+limit);
        await page.click('#archiveScope');
        assert.equal(await page.locator('#mapFilter option').count(),Object.keys(maps).length+1);
        for (const [name,rows] of Object.entries(maps)) {
            await page.selectOption('#mapFilter',name);
            assert.equal(await page.textContent('#matchCount'),Math.min(20,rows.length)+' із '+rows.length+' · у вибірці '+n);
            const first = page.locator('[data-match]').first();
            await first.click();
            assert.equal(await page.locator('.match-extra dd').first().textContent(),rows[0].Kills);
            await first.click();
        }
        await page.selectOption('#mapFilter','');
        for (let count=20;count<n;count+=20) await page.click('#loadMoreMatchesBtn');
        assert.equal(await page.locator('[data-match]').count(),n);
        await page.click('#btn-tab-analytics');
        const history = await page.evaluate(()=>Chart.getChart('eloPredictionChart').data.datasets[0].data.slice(0,-10));
        assert.deepEqual(history,a.history_elo.slice(-100));
        assert.equal(await page.textContent('#predictedEloText'),String(a.elo_scenarios.final_expected));
        const scores = await page.locator('#matchHistoryTableBody td:nth-child(3) strong').allTextContents();
        assert.equal(scores.length,n);
        scores.forEach((score,i)=>{
            const [own, opponent] = score.split(':').map(Number);
            assert.equal(own > opponent, archive[i].Result === '1');
        });
    }
    assert.deepEqual(errors,[]);
} finally {
    await browser.close();
}
