import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyzePcm,makeAudioChart,beatMap,spectralFlux,fluxBands,steadyBeats,rephase,ANALYSIS_VERSION} from '../dist/beat-analysis.js';
import {SONG_LIMIT} from '../dist/engine.js';
// Playable on a phone: lanes in range, nothing past the end, no lane reused within
// .18 s of its last note ending, at most two lanes at once (never on Chill), and
// notes cleared before the next one starts.
function assertPlayable(chart,analysis,difficulty){
  const times=[...new Set(chart.map(n=>n.time))];
  for(const n of chart){
    assert.ok(n.lane>=0&&n.lane<=3);assert.ok(n.time+n.duration<analysis.duration);
    const next=chart.find(b=>b!==n&&b.lane===n.lane&&b.time>=n.time);
    if(next)assert.ok(next.time-n.time-n.duration>=.18,'lane reused too soon at '+n.time);
  }
  for(const time of times){
    const together=chart.filter(n=>n.time===time);
    assert.ok(together.length<=(difficulty==='easy'?1:2),'too many lanes at '+time);
    const after=times.find(t=>t>time),end=Math.max(...together.map(n=>n.time+n.duration));
    if(after!==undefined)assert.ok(after-end>=.1,'no gap after '+time);
  }
}
const rate=11025;
function drumTrack(times,duration=24){
  const samples=new Float32Array(rate*duration);
  for(const time of times)for(let i=0;i<rate*.12;i++){
    const index=Math.round(time*rate)+i;
    if(index<samples.length)samples[index]+=.8*Math.sin(i/rate*2*Math.PI*120)*Math.exp(-i/rate*40);
  }
  return samples;
}
const regular=(bpm,end=23.5)=>Array.from({length:Math.floor((end-.3)/(60/bpm))+1},(_,i)=>.3+i*60/bpm);
test('detected beats match known audio attacks and estimate regular tempos',()=>{
  for(const bpm of [80,100,120,150]){
    const times=regular(bpm),analysis=analyzePcm([drumTrack(times)],rate);
    assert.ok(Math.abs(analysis.bpm-bpm)<=2);
    assert.equal(analysis.events.length,times.length);
    analysis.events.forEach((event,i)=>assert.ok(Math.abs(event.time-times[i])<.025));
    assert.equal(analysis.weakBeat,false);
  }
});
test('tempo changes and silent breaks retain actual attack timing',()=>{
  const times=[...regular(100,7),...regular(150,8).map(t=>t+13)];
  const analysis=analyzePcm([drumTrack(times)],rate);
  assert.equal(analysis.events.length,times.length);
  for(const event of analysis.events)assert.ok(times.some(time=>Math.abs(time-event.time)<.025));
  for(const difficulty of ['easy','normal','hard']){
    for(const note of makeAudioChart(analysis,difficulty))assert.ok(times.some(time=>Math.abs(time-note.time)<.025));
  }
});
test('opposite-phase stereo does not cancel detected beats',()=>{
  const mono=drumTrack(regular(120)),inverted=mono.map(x=>-x);
  const a=analyzePcm([mono],rate),b=analyzePcm([mono,inverted],rate);
  assert.equal(a.bpm,b.bpm);assert.equal(a.events.length,b.events.length);
  a.events.forEach((event,i)=>assert.equal(event.time,b.events[i].time));
});
test('silence rejects and sustained beatless audio uses an audible-only fallback',()=>{
  assert.throws(()=>analyzePcm([new Float32Array(rate*10)],rate),/silentSong/);
  const samples=new Float32Array(rate*12);
  for(let i=0;i<rate*5;i++)samples[i]=.3*Math.sin(2*Math.PI*220*i/rate);
  for(let i=rate*8;i<samples.length;i++)samples[i]=.3*Math.sin(2*Math.PI*220*i/rate);
  const a=analyzePcm([samples],rate);
  assert.equal(a.weakBeat,true);assert.ok(a.events.length>10);
  assert.ok(a.events.every(event=>event.time<5||event.time>=8));
  assert.ok(makeAudioChart(a).length>0);
});
test('chart difficulty stays playable and restart returns fresh notes',()=>{
  const analysis={bpm:120,duration:20,events:Array.from({length:79},(_,i)=>({time:.2+i*.25,band:i%3,strength:1,sustain:.7}))};
  let previous=0;
  for(const difficulty of ['easy','normal','hard']){
    const chart=makeAudioChart(analysis,difficulty);
    assert.ok(chart.length>=previous);previous=chart.length;
    assertPlayable(chart,analysis,difficulty);
    const again=makeAudioChart(analysis,difficulty);assert.deepEqual(chart,again);
    chart[0].status='hit';assert.equal(again[0].status,'pending');
  }
  assert.ok(makeAudioChart(analysis,'easy').some(n=>n.type==='hold'));
});

test('notes follow the beat, not every sound in the song',()=>{
  // A 100 BPM groove: a kick on every beat, a hi-hat between beats, and a
  // singer whose syllables land anywhere. Notes belong on the kicks.
  const bpm=100,beat=60/bpm,duration=30,samples=new Float32Array(rate*duration);
  const hit=(time,freq,amp,decay)=>{for(let i=0;i<rate*.12;i++){const k=Math.round(time*rate)+i;if(k<samples.length)samples[k]+=amp*Math.sin(i/rate*2*Math.PI*freq)*Math.exp(-i/rate*decay);}};
  const kicks=[];for(let t=.5;t<duration-.5;t+=beat){kicks.push(t);hit(t,90,.8,30);hit(t+beat/2,5200,.18,90);}
  let seed=7;const rand=()=>(seed=(seed*16807)%2147483647)/2147483647;
  for(let t=.7;t<duration-.5;t+=.23+rand()*.4)hit(t,700+rand()*500,.25,25);
  const analysis=analyzePcm([samples],rate);
  assert.ok(Math.abs(analysis.bpm-bpm)<=2,'tempo '+analysis.bpm);
  for(const difficulty of ['easy','normal']){
    const chart=makeAudioChart(analysis,difficulty);
    assert.ok(chart.length>(difficulty==='easy'?60:120)*.8*(duration-1)/60/ (difficulty==='easy'?1.2:1.2),difficulty+' has notes: '+chart.length);
    const onBeat=chart.filter(n=>kicks.some(k=>Math.abs(k-n.time)<.035)).length/chart.length;
    assert.ok(onBeat>=.95,difficulty+' notes on the beat: '+onBeat.toFixed(2));
  }
});

test('the chart rises and falls with the song: calm verse, busy chorus',()=>{
  // Verse: a soft kick on each beat over a held pad. Chorus: hard kick, snare on
  // 2 and 4, hi-hats on every eighth. Then the verse returns.
  const bpm=100,beat=60/bpm,duration=48,samples=new Float32Array(rate*duration);
  const hit=(time,freq,amp,decay)=>{for(let i=0;i<rate*.12;i++){const k=Math.round(time*rate)+i;if(k<samples.length)samples[k]+=amp*Math.sin(i/rate*2*Math.PI*freq)*Math.exp(-i/rate*decay);}};
  const chorus=t=>t>=16&&t<32;
  for(let i=0;i<samples.length;i++){const t=i/rate;if(!chorus(t))samples[i]+=.15*Math.sin(2*Math.PI*220*t);}
  for(let n=0,t=.5;t<duration-.5;n++,t=.5+n*beat){
    if(chorus(t)){hit(t,70,.9,30);if(n%2)hit(t,1800,.5,45);hit(t+beat/2,6000,.35,90);}
    else hit(t,70,.35,30);
  }
  const analysis=analyzePcm([samples],rate),map=beatMap(analysis);
  assert.ok(Math.abs(analysis.bpm-bpm)<=2,'tempo '+analysis.bpm);
  const levelAt=time=>map.levels[map.beats.reduce((best,b,k)=>Math.abs(b-time)<Math.abs(map.beats[best]-time)?k:best,0)];
  assert.ok(map.beats.filter(b=>b>18&&b<30).every(b=>levelAt(b)===2),'chorus reads as the peak');
  assert.ok(map.beats.filter(b=>b>3&&b<14).every(b=>levelAt(b)===0),'verse reads as calm');
  for(const difficulty of ['easy','normal','hard']){
    const chart=makeAudioChart(analysis,difficulty);assertPlayable(chart,analysis,difficulty);
    const rate=(from,to)=>new Set(chart.filter(n=>n.time>=from&&n.time<to).map(n=>n.time)).size/(to-from);
    assert.ok(rate(17,31)>=rate(2,15)*1.6,difficulty+' chorus busier than verse: '+rate(17,31).toFixed(2)+' vs '+rate(2,15).toFixed(2));
    const verseHolds=chart.filter(n=>n.type==='hold'&&!chorus(n.time)).length,chords=chart.length-new Set(chart.map(n=>n.time)).size;
    assert.ok(verseHolds>0,difficulty+' holds over the sustained verse');
    if(difficulty==='easy')assert.equal(chords,0);
    else{
      assert.ok(chords>0,difficulty+' has chords');
      assert.ok(chart.every(n=>chart.filter(m=>m.time===n.time).length<2||chorus(n.time)),'chords only in the chorus');
    }
    // Every note is on the beat, or on the half-beat hi-hat in the chorus.
    for(const n of chart){const off=((n.time-.5)/beat%.5+.5)%.5;assert.ok(Math.min(off,.5-off)*beat<.04,difficulty+' note off the grid at '+n.time.toFixed(2));}
  }
  // The verse holds one pitch, so lanes gather where the tune is, but every lane still gets used.
  const lanes=[0,1,2,3].map(l=>makeAudioChart(analysis,'hard').filter(n=>n.lane===l).length);
  assert.ok(Math.min(...lanes)>0,'all four lanes used: '+lanes);
});

test('a syncopated groove keeps its real tempo and the beat lands on the snare and kick',()=>{
  // 136 BPM trap-style bar: kick on 1, the "and" of 2 and 3, snare on 2 and 4,
  // hi-hats on every eighth with a quick triplet roll. Easy to misread at 2/3 speed.
  const bpm=136,beat=60/bpm,duration=40,samples=new Float32Array(rate*duration);
  const hit=(time,freq,amp,decay)=>{for(let i=0;i<rate*.12;i++){const k=Math.round(time*rate)+i;if(k<samples.length)samples[k]+=amp*Math.sin(i/rate*2*Math.PI*freq)*Math.exp(-i/rate*decay);}};
  const onBeat=[];
  for(let bar=0,t=.5;t<duration-2;bar++,t=.5+bar*4*beat){
    for(let b=0;b<4;b++)onBeat.push(t+b*beat);
    for(const k of [0,1.5,2])hit(t+k*beat,60,.9,25);
    for(const s of [1,3])hit(t+s*beat,1900,.6,40);
    for(let e=0;e<8;e++)hit(t+e*beat/2,7000,.18,110);
    if(bar%2)for(let r=0;r<3;r++)hit(t+3.5*beat+r*beat/6,7000,.15,110);
  }
  const analysis=analyzePcm([samples],rate);
  assert.ok(Math.abs(analysis.bpm-bpm)<=2,'tempo '+analysis.bpm);
  assert.equal(analysis.version,ANALYSIS_VERSION);
  const beats=analysis.beats.filter(b=>b>2&&b<duration-3);
  const onGrid=beats.filter(b=>onBeat.some(t=>Math.abs(t-b)<.04)).length/beats.length;
  assert.ok(onGrid>=.95,'beats on the groove: '+onGrid.toFixed(2));
});

test('lanes follow the tune: higher notes to the right, lower to the left, repeats stay',()=>{
  // A piano-like tune in C major over a kick, one note per beat.
  const bpm=100,beat=60/bpm,tune=[60,64,67,72,67,64,62,62,65,69,72,69,67,64,60,60,64,67,71,74,72,67,64,60];
  const duration=4*tune.length*beat/2+2,samples=new Float32Array(rate*duration),played=[];
  for(let n=0;n*beat<duration-1.5;n++){
    const t=.5+n*beat,note=tune[n%tune.length],f=440*Math.pow(2,(note-69)/12);played.push({time:t,note});
    for(let i=0;i<rate*beat*.9;i++){const k=Math.round(t*rate)+i,x=i/rate;if(k>=samples.length)break;
      let tone=0;for(let h=1;h<=5;h++)tone+=Math.sin(2*Math.PI*f*h*x)/h;
      samples[k]+=.25*tone*Math.exp(-x*3)+(x<.12?.6*Math.sin(2*Math.PI*60*x)*Math.exp(-x*30):0);}
  }
  const analysis=analyzePcm([samples],rate);
  assert.equal(analysis.key.name+' '+analysis.key.mode,'C major');
  const sung=analysis.events.filter(e=>e.pitch!==null);
  assert.ok(sung.length>=played.length*.9,'notes with a pitch: '+sung.length+' of '+played.length);
  const right=sung.filter(e=>{const p=played.find(p=>Math.abs(p.time-e.time)<.05);return p&&Math.abs(p.note-e.pitch)<=.5;}).length;
  assert.ok(right>=sung.length*.9,'pitches heard right: '+right+' of '+sung.length);
  for(const difficulty of ['easy','normal','hard']){
    const chart=makeAudioChart(analysis,difficulty);assertPlayable(chart,analysis,difficulty);
    const single=chart.filter(n=>chart.filter(m=>m.time===n.time).length===1);
    let agree=0,pairs=0;
    for(let i=1;i<single.length;i++){
      const a=played.find(p=>Math.abs(p.time-single[i-1].time)<.05),b=played.find(p=>Math.abs(p.time-single[i].time)<.05);
      if(!a||!b||single[i].time-single[i-1].time>2*beat)continue;
      // At the edge of the keys a further step up (or down) has nowhere to go, so staying there counts.
      const move=Math.sign(single[i].lane-single[i-1].lane),edge=b.note>a.note?single[i-1].lane===3:b.note<a.note&&single[i-1].lane===0;
      pairs++;if(Math.sign(b.note-a.note)===move||edge&&move===0)agree++;
    }
    assert.ok(pairs>8&&agree>=pairs*.85,difficulty+' lanes move with the tune: '+agree+' of '+pairs);
    assert.ok(new Set(chart.map(n=>n.lane)).size===4,difficulty+' uses every lane');
  }
});
test('stereo shares one FFT but each channel is still heard on its own',()=>{
  const rate=11025,x=new Float32Array(rate*4);
  for(let i=0;i<x.length;i++){const t=i/rate,beat=t%.5;x[i]=Math.sin(2*Math.PI*220*t)*.2+(beat<.05?Math.sin(2*Math.PI*90*t)*(1-beat/.05):0)*.8+Math.sin(i*12.9898)*.01;}
  const mono=spectralFlux([x],rate),same=spectralFlux([x,x],rate),opposite=spectralFlux([x,x.map(v=>-v)],rate);
  const right=x.map((v,i)=>i%rate<rate/2?v:0),mixed=spectralFlux([x,right],rate);
  for(let i=0;i<mono.length;i++){assert.ok(Math.abs(mono[i]-same[i])<1e-6);assert.ok(Math.abs(mono[i]-opposite[i])<1e-6);}
  assert.ok(mixed.some((v,i)=>Math.abs(v-mono[i])>1e-3),'a different right channel changes the pulse');
});

test('songs that ship with the game have their audio, a current analysis, and playable charts',async()=>{
  const {SONGS}=await import('../dist/songs.js');const {createHash}=await import('node:crypto');
  assert.ok(SONGS.length>=1);assert.equal(new Set(SONGS.map(song=>song.id)).size,SONGS.length,'song ids are unique');
  for(const song of SONGS){
    assert.ok(song.duration<=SONG_LIMIT+.05,song.id+' is longer than a round');
    const [file,tag]=song.file.split('?v=');
    assert.equal(tag,createHash('sha1').update(readFileSync(new URL('../dist/'+file,import.meta.url))).digest('hex').slice(0,10),song.id+' audio changed; run node scripts/bundle-songs.mjs');
    assert.equal(song.analysis.version,ANALYSIS_VERSION,song.id+' analysed by an older version; run node scripts/bundle-songs.mjs');
    for(const difficulty of ['easy','normal','hard']){const chart=makeAudioChart(song.analysis,difficulty);assert.ok(chart.length>song.duration*.5,song.id+' '+difficulty+' notes: '+chart.length);assertPlayable(chart,song.analysis,difficulty);}
  }
});

test('a stretch where the hits land between the beats moves over by half a beat, and the bars stay in place',()=>{
  const beat=.5, beats=Array.from({length:64},(_,k)=>k*beat);
  // Hits on the beat, then 24 beats where they all fall halfway between, then back on the beat.
  const events=beats.map((time,k)=>({time:k>=20&&k<44?time+beat/2:time,strength:1,band:0}));
  const moved=rephase(beats,events,beat);
  assert.equal(moved.length,beats.length);
  const onHit=moved.filter(t=>events.some(e=>Math.abs(e.time-t)<.03)).length;
  assert.ok(onHit>=60,`${onHit} of 64 beats on a hit`);
  assert.deepEqual(moved.slice(0,18),beats.slice(0,18));
  assert.deepEqual(moved.slice(48),beats.slice(48));
  // A grid already on the hits is left alone.
  assert.deepEqual(rephase(beats,beats.map(time=>({time,strength:1,band:0})),beat),beats);
});

// A dance track: kick on every beat and an open hi-hat between beats, except in
// the break, where only a loud bass note halfway between the beats plays on.
function danceTrack({bpm=150,duration=60,breaks=[],shiftAt=Infinity,shift=0,first=.2}){
  const beat=60/bpm,samples=new Float32Array(rate*duration),kicks=[];
  const add=(time,length,wave)=>{const from=Math.round(time*rate);for(let i=0;i<length*rate&&from+i<samples.length;i++)samples[from+i]+=wave(i/rate);};
  const kick=x=>.8*Math.sin(2*Math.PI*(55*x+4*(1-Math.exp(-x*40))))*Math.exp(-x*12)+(x<.006?.25*Math.sin(2*Math.PI*3200*x):0);
  const bass=x=>.3*Math.sin(2*Math.PI*70*x)*Math.min(1,x*60)*Math.min(1,Math.max(0,(beat*.45-x)*60));
  const hat=x=>.12*Math.sin(2*Math.PI*4100*x+9*Math.sin(2*Math.PI*1730*x))*Math.exp(-x*45);
  for(let k=0;;k++){
    let t=first+k*beat;if(t>=shiftAt)t+=shift*beat;if(t>=duration-.5)break;
    kicks.push(t);const quiet=breaks.some(([a,b])=>t>=a&&t<b);
    if(!quiet)add(t,.25,kick);
    add(t+beat/2,beat*.45,bass);add(t+beat/2,.1,hat);
  }
  return {samples,kicks,beat};
}
const onKicks=(beats,kicks)=>beats.filter(b=>kicks.some(k=>Math.abs(k-b)<.045)).length/beats.length;

test('the beat stays on the kick through breaks where only an off-beat bass plays on',()=>{
  for(const bpm of [140,150,160]){
    const breaks=[[16,28],[40,52]],{samples,kicks,beat}=danceTrack({bpm,breaks}), analysis=analyzePcm([samples],rate);
    assert.ok(Math.abs(analysis.tempo-bpm)<.05,'tempo '+analysis.tempo);
    assert.ok(onKicks(analysis.beats,kicks)>=.99,bpm+' beats on the kick: '+onKicks(analysis.beats,kicks).toFixed(2));
    const gaps=analysis.beats.slice(1).map((t,i)=>t-analysis.beats[i]);
    assert.ok(gaps.every(g=>Math.abs(g-beat)<.005),bpm+' one steady grid');
    for(const difficulty of ['easy','normal','hard'])assertPlayable(makeAudioChart(analysis,difficulty),analysis,difficulty);
  }
});

test('a track cut in the middle of a beat is followed to its new place, and only there',()=>{
  for(const shift of [.5,.3]){
    const {samples,kicks}=danceTrack({duration:100,shiftAt:50,shift}), steady=steadyBeats(fluxBands([samples],rate));
    assert.ok(steady,'still a steady track');assert.equal(steady.parts,2);
    const analysis=analyzePcm([samples],rate);
    assert.ok(onKicks(analysis.beats,kicks)>=.97,shift+' beats on the kick: '+onKicks(analysis.beats,kicks).toFixed(2));
  }
});

// The place in the beat a song's kicks and snares really mark, against the beats found.
const share=(beats,marks)=>beats.filter(b=>marks.some(k=>Math.abs(k-b)<.045)).length/beats.length;
function drums(duration,hits){
  const samples=new Float32Array(rate*duration);let seed=7;const noise=()=>(seed=(seed*16807)%2147483647)/1073741823.5-1;
  const sound={
    kick:x=>.8*Math.sin(2*Math.PI*(55*x+4*(1-Math.exp(-x*40))))*Math.exp(-x*12),
    bass:(x,length)=>.55*Math.sin(2*Math.PI*62*x)*Math.min(1,x*90)*Math.min(1,Math.max(0,(length-x)*60)),
    snare:x=>.45*noise()*Math.exp(-x*28)+.2*Math.sin(2*Math.PI*190*x)*Math.exp(-x*30),
    hat:x=>.08*noise()*Math.exp(-x*90),
  };
  for(const [kind,time,length] of hits){const from=Math.round(time*rate);for(let i=0;i<length*rate&&from+i<samples.length;i++)samples[from+i]+=sound[kind](i/rate,length);}
  return samples;
}

test('a hip-hop beat follows its snare on two and four, not kicks and bass that fall between the beats',()=>{
  const beat=60/100,hits=[],beats=[];
  for(let bar=0;bar*4*beat<60;bar++){
    const at=q=>.3+(bar*4+q)*beat;for(let q=0;q<4;q++)beats.push(at(q));
    for(const q of [1.5,2.5,0])hits.push(['kick',at(q),.25]);
    hits.push(['bass',at(1.5),beat*.9],['bass',at(3.5),beat*.9],['snare',at(1),.2],['snare',at(3),.2]);
    for(let q=0;q<4;q+=.5)hits.push(['hat',at(q),.05]);
  }
  const analysis=analyzePcm([drums(60,hits)],rate);
  assert.ok(Math.abs(analysis.tempo-100)<.1,'tempo '+analysis.tempo);
  assert.ok(share(analysis.beats,beats)>=.97,'beats on the beat: '+share(analysis.beats,beats).toFixed(2));
});

test('a long break with a loud held off-beat bass does not move the beat',()=>{
  // Kicks for 10 s, then 40 s with only the bass between the beats, then kicks again.
  const beat=60/150,hits=[],beats=[];
  for(let k=0;;k++){
    const t=.2+k*beat;if(t>=120)break;beats.push(t);
    if(t<10||t>=50)hits.push(['kick',t,.25]);
    hits.push(['bass',t+beat/2,beat*.48],['hat',t+beat/2,.05]);
  }
  const samples=drums(120,hits), steady=steadyBeats(fluxBands([samples],rate));
  assert.equal(steady.parts,1,'no cut');
  const analysis=analyzePcm([samples],rate);
  assert.ok(share(analysis.beats,beats)>=.97,'beats on the kick: '+share(analysis.beats,beats).toFixed(2));
});

test('a song that does not keep one tempo is left to the beat tracker',()=>{
  // The same track played up to 6% faster and slower, as a live band would.
  const {samples}=danceTrack({duration:70}),drifting=Float32Array.from({length:rate*60},(_,i)=>{const t=i/rate,x=(t+.3*Math.sin(t/10*Math.PI/1.5))*rate,k=Math.max(0,Math.floor(x));return samples[k]+(samples[k+1]-samples[k])*(x-k);});
  assert.equal(steadyBeats(fluxBands([drifting],rate)),null);
});

test('a short song whose tempo wanders is followed, not laid on a grid that mostly agrees',()=>{
  // Kicks only, each gap a little longer or shorter than the last.
  for(const [bpm,amount,turn,duration] of [[60,.02,30,31],[60,.05,4,45],[90,.05,4,180]]){
    const hits=[],beats=[];let t=.3,i=0;
    while(t<duration-.4){beats.push(t);hits.push(['kick',t,.2]);t+=60/bpm*(1+amount*Math.sin(i++/turn));}
    const name=`${bpm} BPM, ${amount*100}% over ${duration} s`, samples=drums(duration,hits);
    assert.equal(steadyBeats(fluxBands([samples],rate)),null,name);
    const found=analyzePcm([samples],rate).beats;
    assert.ok(share(found,beats)>=.9,name+' beats on the kick: '+share(found,beats).toFixed(2));
  }
});

// 120 BPM: 8 loud bars, 12 quiet bars, then the song comes back hard at 40 s.
function dropSong(quiet=(k,beat)=>[{time:k*beat,strength:.15,band:1,sustain:.1}]){
  const beat=.5, beats=Array.from({length:128},(_,k)=>k*beat), events=[];
  beats.forEach((time,k)=>{
    if(k>=32&&k<80){events.push(...quiet(k,beat));return;}
    events.push({time,strength:1,band:0,sustain:.1},{time:time+beat/2,strength:.7,band:2,sustain:.1});
  });
  return {version:ANALYSIS_VERSION,bpm:120,tempo:120,beats,events:events.sort((a,b)=>a.time-b.time),duration:64};
}
const longestRest=chart=>{const times=[...new Set(chart.map(n=>n.time))];return Math.max(...times.slice(1).map((t,i)=>t-times[i]));};

test('a drop is built up to, held back for a breath, then bursts',()=>{
  const song=dropSong(), map=beatMap(song);
  assert.deepEqual(map.drops,[80]);
  assert.deepEqual([64,68,72,76,80,84].map(k=>[map.build[k],map.burst[k]]),[[0,-1],[1,-1],[2,-1],[3,-1],[-1,0],[-1,1]]);
  for(const difficulty of ['easy','normal','hard']){
    const chart=makeAudioChart(song,difficulty), moments=(from,to)=>new Set(chart.filter(n=>n.time>=from-.01&&n.time<to-.01).map(n=>n.time)).size;
    assertPlayable(chart,song,difficulty);
    assert.equal(moments(difficulty==='hard'?39.5:39,40),0,difficulty+' breath before the drop');
    assert.equal(moments(40,40.02),1,difficulty+' a note right on the drop');
    assert.ok(moments(36,39)/3>moments(32,34)/2,difficulty+' the build-up gets busier');
    assert.ok(moments(40,42)/2>=2*moments(20,32)/12,difficulty+' the drop is at least twice as busy as the quiet part');
    const both=chart.filter(n=>n.time>=40&&n.time<42&&chart.some(m=>m!==n&&m.time===n.time)).map(n=>n.time);
    assert.deepEqual([...new Set(both)],difficulty==='easy'?[]:difficulty==='normal'?[40,41]:[40,40.5,41,41.5],difficulty+' two lanes on the drop');
  }
});

test('quiet parts have real rests, never longer than about three seconds',()=>{
  const song=dropSong();
  for(const difficulty of ['easy','normal','hard']){
    const chart=makeAudioChart(song,difficulty), quiet=chart.filter(n=>n.time>=16&&n.time<=32.01);
    assert.ok(longestRest(quiet)>=2,difficulty+' rest in the quiet part: '+longestRest(quiet));
    assert.ok(longestRest(chart)<=3.2,difficulty+' longest rest: '+longestRest(chart));
  }
  // No steady grid, and every quiet sound a little late: the notes follow those sounds instead of stopping.
  const loose=dropSong((k,beat)=>[{time:k*beat+.1,strength:.15,band:1,sustain:.1}]);
  loose.beats=loose.beats.map((time,k)=>time+(k%2?.004:0));
  for(const difficulty of ['easy','normal','hard']){
    const chart=makeAudioChart(loose,difficulty);assertPlayable(chart,loose,difficulty);
    assert.ok(longestRest(chart)<=3.25,difficulty+' no long hole: '+longestRest(chart));
  }
});

test('one odd bar does not flip a section, and a song with no drop keeps its own levels',()=>{
  const song=dropSong((k,beat)=>[{time:k*beat,strength:k>=44&&k<48?.9:.15,band:1,sustain:.1}]);
  assert.ok(beatMap(song).levels.slice(36,60).every(level=>level===0));
  const flat={...song,events:song.beats.map((time,k)=>({time,strength:k>=32&&k<40?.2:1,band:0,sustain:.1})).filter((e,k)=>k<64),beats:song.beats.slice(0,44),duration:22};
  assert.deepEqual(beatMap(flat).drops,[]);
});

test('the drop always has its note, also in a fast song and when the hit comes a little early',()=>{
  for(const beat of [.5,.4,.375])for(const early of [0,.03,.06]){
    const song=dropSong(), at=time=>time/.5*beat;
    Object.assign(song,{bpm:Math.round(60/beat),tempo:60/beat,duration:at(64),beats:song.beats.map(at)});
    song.events=song.events.map(e=>({...e,time:at(e.time)-(e.time>=40&&Number.isInteger(e.time*2)?early:0)}));
    assert.deepEqual(beatMap(song).drops,[80]);
    for(const difficulty of ['easy','normal','hard']){
      const chart=makeAudioChart(song,difficulty), drop=song.beats[80], name=`${difficulty}, beat ${beat}, ${early} early`;
      assertPlayable(chart,song,difficulty);
      const on=k=>chart.some(n=>n.time>song.beats[k]-early-.02&&n.time<song.beats[k]+.02);
      assert.ok(on(80),name+': a note on the drop');
      if(difficulty!=='easy')assert.ok([81,82,83].every(on),name+': a note on every beat of its first bar');
      assert.ok(!chart.some(n=>n.time>drop-early-beat*.9&&n.time<drop-early-.02),name+': nothing in the beat before it');
    }
  }
});

test('a drop with no clear hit on its first beat, in a song that is not steady, still has its note',()=>{
  const song=dropSong();song.beats=song.beats.map((time,k)=>time+(k%2?.004:0));
  song.events=song.events.filter(e=>Math.abs(e.time-40)>.1&&Math.abs(e.time-39.5)>.1&&Math.abs(e.time-39)>.1);
  // The bass still marks the first beat of the bar, though it is missing on the drop.
  song.events=song.events.map(e=>e.band===0&&e.time%2?{...e,strength:.8}:e);
  assert.deepEqual(beatMap(song).drops,[80]);
  for(const difficulty of ['easy','normal','hard'])assert.ok(makeAudioChart(song,difficulty).some(n=>Math.abs(n.time-40)<=.13),difficulty);
});

test('a song that starts in the middle of a bar does not get a drop out of its first full bar',()=>{
  // One beat, then a first full bar a little softer than the next, as intros often are.
  const beat=.5, beats=Array.from({length:129},(_,k)=>k*beat), loud=k=>k<33||k>=81;
  const events=beats.flatMap((time,k)=>loud(k)?[{time,strength:k>0&&k<5?.85:1,band:k%4===1?0:2,sustain:.1}]:[{time,strength:.15,band:1,sustain:.1}]);
  const map=beatMap({version:ANALYSIS_VERSION,bpm:120,tempo:120,beats,events,duration:64.5});
  assert.equal(map.downbeat,1);assert.deepEqual(map.drops,[81]);
});
