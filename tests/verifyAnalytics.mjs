import assert from 'node:assert/strict';

// Independent checks against raw match fields. No stored player data required.
export function verifyAnalytics(f, elo) {
    const ms = f.match_history;
    const n = ms.length;
    const { playstyle: style, stability: stab, clustering: clusters, win_conditions: wc, elo_scenarios: e } = f.analytics;
    const sum = (fn, rows=ms) => rows.reduce((v,m)=>v+fn(m),0);
    const total = field => sum(m=>Number(m[field]));
    const kd = m => Number(m.Deaths)>0 ? m.Kills/m.Deaths : NaN;
    const wins = rows => rows.filter(m=>m.Result==='1').length;
    const close = (x,y) => assert.ok(Math.abs(x-y)<1e-8, x+' vs '+y);
    const tenth = x => Math.sign(x)*Math.round(Math.abs(x)*10)/10;
    const valid = ms.filter(m=>Number.isFinite(kd(m)));
    const mean = sum(kd,valid)/valid.length;
    const sigma = Math.sqrt(Math.max(0,sum(m=>kd(m)**2,valid)/valid.length-mean**2));
    close(stab.mean_kd,mean);
    close(stab.kd_std_dev,sigma);
    assert.equal(stab.score, Math.max(0,Math.round(100-75*sigma)));
    const radar=[total('Sniper Kills')/8,total('First Kills')/3.5,total('Assists')/6,
        (total('Triple Kills')+total('Quadro Kills')+total('Penta Kills'))/1.2,total('Headshots %')/60,total('ADR')/105];
    radar.forEach((v,i)=>close(style.radar_scores[i],Math.min(100,v*100/n)));
    if(style.style_matches===n && style.scores){
        const r=total('rounds');
        const peer = k=>sum(m=>m.peers[k]);
        const scale=sum(m=>m.peers.players*m.rounds)/r;
        const clip=x=>Math.min(100,Math.max(0,x));
        const freq=clip((total('Entry Count')/r*100-15)*100/11);
        const duel=(total('Entry Wins')+10)*100/(total('Entry Count')+20);
        const utility=total('Utility Damage')*total('Utility Successes')*peer('throws')*scale/
            (peer('damage')*peer('hits')*Math.max(1,total('Utility Count')));
        const clutch=(k,p)=>clip(100*(total(k+'Wins')/p+20)/(total(k+'Count')+20)-50);
        const expected={
            Sniper:clip(total('Sniper Kills')*80/(r*0.15)),
            Entry:0.6*freq+0.4*duel,Anchor:(100-freq+duel)/2,
            Support:0.6*clip(100*utility-50)+0.4*clip(100*scale*total('Flash Successes')/peer('flashes')-50),
            Clutcher:0.45*clutch('1v1',0.379)+0.55*clutch('1v2',0.218)
        };
        assert.equal(style.rounds,r);
        assert.equal(style.scores.length,5);
        for(const s of style.scores) close(s.score,tenth(expected[s.name]));
    }
    const group=m=>kd(m)>=1.3 || (kd(m)>=1.15 && +m.ADR>=90) ? 'star':
        (+m.ADR<55 || (+m.ADR<65 && kd(m)<0.95)) ? 'low':'mid';
    for(const k of ['star','mid','low']){
        const indices=ms.flatMap((m,i)=>Number.isFinite(kd(m)) && m.ADR!=='' && group(m)===k?[i]:[]);
        assert.deepEqual((clusters[k+'_points']??[]).map(p=>p.match_index),indices);
        close(clusters[k+'_percent'],tenth(100*indices.length/valid.length));
    }
    const base=wins(ms)*100/n;
    close(wc.baseline_win_rate,tenth(base));
    const adr=total('ADR')/n;
    const groups={high_kd:m=>kd(m)>=1.15,high_adr:m=>+m.ADR+1e-9>=adr,
        high_kills:m=>+m.Kills>=18,high_entry:m=>+m['First Kills']>=2,high_assists:m=>+m.Assists>=5};
    for(const [key,predicate] of Object.entries(groups)){
        const rows=ms.filter(predicate);
        const value=100*wins(rows)/rows.length;
        assert.equal(wc[key].total_matches,rows.length);
        assert.equal(wc[key].win_rate,rows.length?tenth(value):null);
        assert.equal(wc[key].diff_from_baseline,rows.length?tenth(value-base):null);
    }
    // Enumerate all 1024 win/loss sequences instead of using the Go recurrence.
    const p=Math.max(.2,Math.min(.8,wins(ms)/n));
    const mass=Array(11).fill(0);
    for(let mask=0;mask<1024;mask++){
        const w=mask.toString(2).replaceAll('0','').length;
        mass[w]+=p**w*(1-p)**(10-w);
    }

    const quantile=q=>mass.findIndex((_,i)=>mass.slice(0,i+1).reduce((x,y)=>x+y,0)>=q);
    for (const [report,step] of [[e,25],[f.analytics.premium_elo_scenarios,30]]) {
        assert.equal(report.step,step);
        const finish=w=>elo+(2*w-10)*step;
        for(const [key,w] of [['expected',Math.round(10*p)],['optimistic',quantile(.9)],['pessimistic',quantile(.1)]]){
            assert.equal(report['final_'+key],finish(w));
            const path=report[key+'_path'];
            assert.equal(path.length,10);
            assert.equal(path.at(-1),finish(w));
            path.forEach((v,i)=>assert.equal(Math.abs(v-(path[i-1]??elo)),step));
        }
    }
    let rating=elo;
    const history=ms.map(m=>{
        const post=m.elo_observation?.elo ?? rating;
        rating=post+(m.Result==='1'?-1:1)*(m.match_mode==='premium'?30:25);
        return post;
    }).reverse();
    assert.deepEqual(f.analytics.history_elo,history);
    const slope=history.reduce((s,y,i)=>s+(2*i-n+1)*y,0)*6/(n*(n*n-1));
    close(f.elo_trend,slope);
    assert.equal(f.regression_elo_1,undefined);
}
