import { verifyAnalytics } from './verifyAnalytics.mjs';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';

const [origin, player, staticURL] = process.argv.slice(2);
const local = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({headless:true,executablePath:existsSync(local)?local:undefined});
try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type()==='error') errors.push([msg.text(),msg.location().url]); });
    page.on('response', r => { if(r.status()>=400) console.log('HTTP',r.status(),new URL(r.url()).pathname); });
    await page.goto(staticURL || origin);
    await page.fill('#nicknameInput', player);
    let previous;
    for (const n of [30,200,30,200]) {
        const start=Date.now();
        const response=page.waitForResponse(r=>r.url().startsWith(origin+'/api/player/'),{timeout:60000});
        await page.click(n===30?'#searchBtn':'#deepScanBtn');
        const res=await response;
        const data=await res.json();
        const f=data.recent_form;
        const matches=f?.match_history??[];
        console.log(n, Date.now()-start, 'ms', res.status(), data.error ?? data.report?.source,
            'count', matches.length, 'ADR', f?.avg_adr, 'wins', f?.activity?.total_wins);
        assert.equal(res.status(),200);
        await page.locator('#playerCard').waitFor();
        await page.locator('#deepScanBtn:enabled').waitFor();
        assert.equal(await page.isVisible('#reportStatus'),false);
        assert.doesNotMatch(await page.textContent('#matchHistoryTableBody'),/Режим невідомий/);
        assert.equal(await page.textContent('#playerElo'), String(data.games.cs2.faceit_elo));
        assert.equal(data.nickname.toLowerCase(),player.toLowerCase());
        assert.equal(data.report.source,previous?.[n]?'cache':'faceit');
        assert.equal(data.report.partial,false);
        assert.equal(data.report.stats_unavailable,false);
        assert.equal(matches.length,n);
        assert.equal(new Set(matches.map(m=>m['Match Id'])).size,n);
        assert.ok(matches.every((m,i)=>m.created_at>0 && (!i || matches[i-1].created_at>=m.created_at)));
        assert.equal(f.activity.total_matches,n);
        assert.equal(f.analytics.win_conditions.sample_size,n);
        assert.equal(await page.locator('#matchResults > div').count(),30);
        for(const tab of ['maps','activity','analytics','matches','summary']){
            await page.click('#btn-tab-'+tab);
            await page.locator('#tab-'+tab).waitFor({timeout:3000});
        }
        assert.equal(new URL(page.url()).searchParams.get('player'),data.nickname);
        assert.equal(await page.textContent('#matchCount'),'20 із '+n);
        assert.equal(await page.locator('#matchHistoryTableBody a').first().getAttribute('href'),
            'https://www.faceit.com/en/cs2/room/'+matches[0]['Match Id']);
        const full=data.archive_form ?? f;
        const expected=previous?.[200] ? 200 : n;
        assert.equal(full.match_history.length,expected);
        assert.equal(full.activity.total_matches,expected);
        assert.equal(Object.values(full.activity.match_counts_by_date).reduce((a,b)=>a+b,0),expected);
        verifyAnalytics(full, data.games.cs2.faceit_elo);
        const a = full.analytics;
        if(a.playstyle.scores?.length) assert.ok((await page.textContent('#roleSummary')).includes(a.playstyle.style_matches+' матчів'));
        assert.ok((await page.textContent('#stabilityDetails')).includes('Матчів: '+a.stability.sample_size));
        console.log('Archive',expected,'style',a.playstyle.style_matches,'stability',a.stability.sample_size);
        assert.equal(await page.textContent('#playstyleRoleText'),a.playstyle.role);
        assert.equal(await page.locator('#styleScores > div').count(),a.playstyle.scores?.length ?? 0);
        assert.equal(await page.textContent('#stabilityScoreText'),String(a.stability.score));
        assert.equal(await page.locator('#winConditionsContainer > div').count(),6);
        assert.ok((await page.textContent('#winConditionsContainer')).includes(a.win_conditions.baseline_win_rate+'%'));
        console.log('Modes',await page.textContent('#modeCoverage'));
        const samples=matches.filter(m=>m.elo_observation);
        assert.ok(samples.length<=1);
        if(samples.length){
            const o=matches[0].elo_observation;
            assert.equal(o.source,'faceit_profile');
            assert.equal(o.match_id,matches[0]['Match Id']);
            assert.ok(o.observed_at>=o.finished_at+180);
            assert.equal(o.elo,data.games.cs2.faceit_elo);
            assert.doesNotMatch(await page.textContent('#matchHistoryTableBody'), /Знімок FACEIT|\d+ Elo/);
            const observed = await page.evaluate(() => Chart.getChart('eloPredictionChart').data.datasets.find(ds=>ds.showLine===false).data);
            assert.equal(observed.at(-1),o.elo);
            console.log('Profile sample',o.elo,o.observed_at);
        }
        assert.deepEqual(await page.evaluate(()=>Chart.getChart('eloPredictionChart').data.datasets[0].data.slice(0,-10)),a.history_elo.slice(-100));
        if (n===200) console.log('Verified analytics',a.playstyle.role,a.playstyle.secondary,a.playstyle.scores,a.stability.score,a.elo_scenarios.final_expected,a.premium_elo_scenarios.final_expected);
        assert.equal(await page.textContent('#paMatches'),String(expected));
        assert.equal(await page.textContent('#predictedEloText'),String(a.elo_scenarios.final_expected));
        await page.click('#btn-tab-analytics');
        const mapNames = await page.locator('#mapStatsContainer > div > div:first-child span').allTextContents();
        const maps = data.stats.segments.filter(s => /^map$/i.test(s.type) && /^5v5$/i.test(s.mode));
        assert.ok(maps.length, 'Expected 5v5 maps, received ' + JSON.stringify(data.stats.segments.map(s => [s.type,s.mode])));
        assert.deepEqual([...mapNames].sort(),maps.map(s=>s.label.replace('de_', '')).sort());
        const overview = matches.slice(0,30);
        const adr = overview.reduce((sum, m)=>sum+Number(m.ADR),0)/overview.length;
        assert.equal(await page.textContent('#playerADR'),adr.toFixed(1));
        assert.equal(f.activity.total_wins,matches.filter(m=>m.Result==='1').length);
        assert.ok(Math.abs(f.avg_adr-matches.reduce((sum,m)=>sum+Number(m.ADR),0)/n)<1e-6);
        await page.click('#btn-tab-matches');
        while (await page.isVisible('#loadMoreMatchesBtn')) {
            await page.click('#loadMoreMatchesBtn');
            assert.ok(await page.locator('#matchHistoryTableBody tr').count() <= n);
        }
        assert.equal(await page.locator('#matchHistoryTableBody tr').count(),n);
        previous??={mapNames};
        assert.deepEqual(mapNames,previous.mapNames);
        if(previous[n]) assert.deepEqual(matches,previous[n]);
        previous[n]=matches;
        if(n===200) assert.deepEqual(matches.slice(0,30),previous[30]);
    }
    if (staticURL) {
        await page.goto(origin);
        await page.fill('#nicknameInput',player);
        await page.click('#searchBtn');
        await page.locator('#playerCard').waitFor();
        assert.equal(await page.textContent('#paMatches'),'200');
        assert.equal(await page.isVisible('#reportStatus'),false);
        console.log('Search OK on both static frontend and Go',origin);
    }
    assert.deepEqual(errors,[]);
} finally { await browser.close(); }
