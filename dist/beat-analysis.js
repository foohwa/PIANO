// Audio-derived onsets, not a fixed/random chart. Runs in a worker in the browser.
// Saved songs analysed by an older version are analysed again when picked.
export const ANALYSIS_VERSION=5;
export function analyzePcm(channels, sampleRate, onProgress = () => {}) {
  const length=channels[0]?.length||0, hop=Math.max(1,Math.round(sampleRate*.01));
  const frameCount=Math.ceil(length/hop), dt=hop/sampleRate;
  const bands=[new Float32Array(frameCount),new Float32Array(frameCount),new Float32Array(frameCount)];
  const energy=new Float32Array(frameCount), lowState=channels.map(()=>0), midState=channels.map(()=>0);
  const lowAlpha=1-Math.exp(-2*Math.PI*180/sampleRate), midAlpha=1-Math.exp(-2*Math.PI*1800/sampleRate);
  // Sum channel powers separately so opposite-phase stereo never cancels a beat.
  for(let frame=0;frame<frameCount;frame++){
    const end=Math.min(length,(frame+1)*hop), begin=frame*hop;
    for(let ch=0;ch<channels.length;ch++){
      const pcm=channels[ch];let low=lowState[ch],mid=midState[ch];
      for(let i=begin;i<end;i++){
        const x=pcm[i];low+=lowAlpha*(x-low);mid+=midAlpha*(x-mid);
        bands[0][frame]+=low*low;bands[1][frame]+=(mid-low)**2;bands[2][frame]+=(x-mid)**2;energy[frame]+=x*x;
      }
      lowState[ch]=low;midState[ch]=mid;
    }
    const count=Math.max(1,(end-begin)*channels.length);
    energy[frame]=Math.sqrt(energy[frame]/count);
    for(const band of bands)band[frame]=Math.sqrt(band[frame]/count);
    if(frame%1000===0)onProgress(.4*frame/frameCount);
  }
  let maxEnergy=0;for(const value of energy)maxEnergy=Math.max(maxEnergy,value);
  if(maxEnergy<.0001)throw new Error('silentSong');
  const flux=new Float32Array(frameCount), bandFlux=bands.map(()=>new Float32Array(frameCount));
  for(let i=1;i<frameCount;i++)for(let band=0;band<3;band++){
    const baseline=(bands[band][Math.max(0,i-1)]+bands[band][Math.max(0,i-2)]+bands[band][Math.max(0,i-3)])/3;
    const rise=Math.max(0,bands[band][i]-baseline);
    bandFlux[band][i]=rise;
    flux[i]+=rise*[1.45,1,.8][band];
  }
  const prefix=new Float64Array(frameCount+1);let maxFlux=0;
  for(let i=0;i<frameCount;i++){prefix[i+1]=prefix[i]+flux[i];maxFlux=Math.max(maxFlux,flux[i]);}
  const onsets=[];
  for(let i=1;i<frameCount-1;i++){
    const left=Math.max(0,i-45),right=Math.min(frameCount,i+46),local=(prefix[right]-prefix[left])/(right-left);
    if(flux[i]<Math.max(local*1.65,maxFlux*.025,.00002)||energy[i]<maxEnergy*.008||flux[i]<flux[i-1]||flux[i]<=flux[i+1])continue;
    let band=0;for(let b=1;b<3;b++)if(bandFlux[b][i]>bandFlux[band][i])band=b;
    // Timestamp the beginning of the attack, rather than its louder peak.
    let attack=i;while(attack>Math.max(0,i-4)&&energy[attack-1]<energy[attack]&&energy[attack-1]>energy[i]*.12)attack--;
    let tail=i;while(tail<Math.min(frameCount-1,i+120)&&energy[tail+1]>Math.max(energy[i]*.28,maxEnergy*.012))tail++;
    const onset={time:attack*dt,strength:flux[i]/Math.max(maxFlux,.00001),band,sustain:(tail-i)*dt};
    const previous=onsets.at(-1);
    if(previous&&onset.time-previous.time<.12){if(onset.strength>previous.strength)onsets[onsets.length-1]=onset;}
    else onsets.push(onset);
  }
  onProgress(.45);
  // Inter-onset tempo votes. Actual note timestamps stay on detected attacks,
  // allowing tempo changes without drifting onto a synthetic BPM grid.
  const votes=new Float64Array(181);
  for(let i=0;i<onsets.length;i++)for(let j=i+1;j<Math.min(onsets.length,i+9);j++){
    const gap=onsets[j].time-onsets[i].time;if(gap>3)break;
    let bpm=60/gap;while(bpm<70)bpm*=2;while(bpm>180)bpm/=2;
    const center=Math.round(bpm),weight=Math.sqrt(onsets[i].strength*onsets[j].strength)/(j-i);
    for(let d=-2;d<=2;d++)if(center+d>=70&&center+d<=180)votes[center+d]+=weight*(3-Math.abs(d));
  }
  let bpm=120;for(let b=70;b<=180;b++)if(votes[b]>votes[bpm])bpm=b;
  const total=votes.reduce((a,b)=>a+b,0),confidence=total?Math.min(1,votes[bpm]*8/total):0;
  const duration=length/sampleRate, weakBeat=onsets.length<Math.max(5,duration/5)||confidence<.12;
  let events=onsets;
  // Beatless/ambient music still gets a playable chart, explicitly labelled as
  // a gentle fallback; skip silence rather than inventing beats in silent gaps.
  if(onsets.length<Math.max(3,duration/12)){
    events=[];
    for(let time=.4;time<duration-.3;time+=.5){
      if(energy[Math.min(frameCount-1,Math.floor(time/dt))]>maxEnergy*.025)events.push({time,strength:.4,band:1,sustain:.35});
    }
    bpm=120;
  }
  // The beat grid, then lined up with the song's own attacks: the pulse peaks a
  // little before the sound is heard, so the grid moves by the typical gap.
  const flux3=fluxBands(channels,sampleRate,p=>onProgress(.45+.35*p)), steady=steadyBeats(flux3), pulse=steady||pulseBeats(flux3.all), near=nearFinder(events);
  const gaps=pulse.beats.map(time=>near(time,.06)?.time-time).filter(Number.isFinite).sort((a,b)=>a-b);
  const shift=Math.max(-.04,Math.min(.04,gaps[gaps.length>>1]??0));
  const placed=pulse.beats.map(time=>Math.round((time+shift)*1000)/1000).filter(time=>time>=0&&time<duration);
  const beats=steady?placed:rephase(placed,events,60/pulse.bpm);
  // The tempo shown for the song is the one its notes follow.
  const tempo=pulse.bpm;bpm=Math.round(tempo);
  const melody=melodyTrack(channels,sampleRate,p=>onProgress(.8+.17*p));
  for(const event of events)event.pitch=pitchAt(melody,event.time);
  const key=songKey(channels,sampleRate);
  const waveform=Array.from({length:96},(_,i)=>{
    let value=0;for(let j=Math.floor(i*frameCount/96);j<Math.floor((i+1)*frameCount/96);j++)value=Math.max(value,energy[j]);
    return value/maxEnergy;
  });
  onProgress(1);
  return {version:ANALYSIS_VERSION,bpm,tempo,beats,confidence,weakBeat,events,key,melody,waveform,duration};
}

// The beat itself. The song's sound is split into 48 bands from 40 Hz to
// 5 kHz, 100 times a second, and every rise in any band counts towards the
// pulse (spectral flux), so drums, bass, chords and voice all mark the beat.
// The tempo is how that pulse repeats, leaning toward everyday tempos around
// 120 BPM so a song is not read at half or double speed. The beats are then
// threaded through the strongest moments by dynamic programming, which keeps
// the tempo steady but lets it bend with a live drummer.
const FRAME=.01, FFT_SIZE=1024, BANDS=48;
// Bit-reversal order and twiddle factors are worked out once per FFT size.
const fftTables=new Map();
function tables(n){
  let t=fftTables.get(n);
  if(!t){
    const rev=new Uint32Array(n),cos=new Float64Array(n/2),sin=new Float64Array(n/2);
    for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;rev[i]=j;}
    for(let k=0;k<n/2;k++){cos[k]=Math.cos(-2*Math.PI*k/n);sin[k]=Math.sin(-2*Math.PI*k/n);}
    fftTables.set(n,t={rev,cos,sin});
  }
  return t;
}
function fft(re,im){
  const n=re.length,{rev,cos,sin}=tables(n);
  for(let i=1;i<n;i++){const j=rev[i];if(i<j){let v=re[i];re[i]=re[j];re[j]=v;v=im[i];im[i]=im[j];im[j]=v;}}
  for(let len=2;len<=n;len<<=1){
    const half=len>>1,step=n/len;
    for(let i=0;i<n;i+=len)for(let k=0;k<half;k++){const a=i+k,b=a+half,wr=cos[k*step],wi=sin[k*step],tr=re[b]*wr-im[b]*wi,ti=re[b]*wi+im[b]*wr;re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;}
  }
}
// Two channels share one FFT: left as the real part, right as the imaginary
// part. The sum of their powers at bin k is then (|Z[k]|^2+|Z[n-k]|^2)/2, so
// stereo costs no more than mono and the channels are still measured apart.
function channelPower(channels,begin,length,window,re,im,out){
  const n=re.length,size=window.length;out.fill(0);
  for(let c=0;c<channels.length;c+=2){
    const left=channels[c],right=channels[c+1];re.fill(0);im.fill(0);
    for(let i=0;i<size;i++){const k=begin+i;if(k>=0&&k<length){re[i]=left[k]*window[i];if(right)im[i]=right[k]*window[i];}}
    fft(re,im);
    for(let k=0;k<out.length;k++){const m=(n-k)&(n-1);out[k]+=(re[k]*re[k]+im[k]*im[k]+re[m]*re[m]+im[m]*im[m])/2;}
  }
  return out;
}
export const spectralFlux=(channels,sampleRate,onProgress)=>fluxBands(channels,sampleRate,onProgress).all;
// The same pulse, and beside it the rises in the treble alone (above 2 kHz) and
// in the bass alone (30-160 Hz). The bass is measured by its strength, not in
// decibels, where a soft bass note rises as far as a kick drum does: once as it
// is, once gently compressed so a quieter kick still shows.
// Two more tell drums from notes: a drum's burst is over within 80 ms, a note
// rings on. "kick" holds the short bursts at 100-300 Hz, where a kick starts
// before it falls into the bass, and "snare" those above 1.2 kHz.
export function fluxBands(channels,sampleRate,onProgress=()=>{}){
  const length=channels[0]?.length||0, hop=sampleRate*FRAME, frames=Math.max(1,Math.floor(length/hop));
  const window=Float32Array.from({length:FFT_SIZE},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/FFT_SIZE));
  const top=Math.min(5000,sampleRate*.475), edges=Array.from({length:BANDS+1},(_,i)=>Math.round(40*Math.pow(top/40,i/BANDS)/sampleRate*FFT_SIZE));
  const bassFrom=Math.ceil(30/sampleRate*FFT_SIZE),bassTo=Math.ceil(160/sampleRate*FFT_SIZE),bassBins=bassTo-bassFrom,deep=new Float32Array(frames*bassBins);let peak=1e-12;
  const power=new Float64Array(frames*BANDS), re=new Float64Array(FFT_SIZE), im=new Float64Array(FFT_SIZE), bins=new Float64Array(FFT_SIZE/2);let loudest=1e-12;
  for(let t=0;t<frames;t++){
    // Each channel is measured on its own, so opposite-phase stereo never cancels.
    channelPower(channels,Math.round(t*hop)-FFT_SIZE/2,length,window,re,im,bins);
    for(let b=0;b<BANDS;b++){const from=edges[b],to=Math.max(from+1,edges[b+1]);let sum=0;for(let k=from;k<to;k++)sum+=bins[k];power[t*BANDS+b]=sum;}
    for(let b=0;b<BANDS;b++)loudest=Math.max(loudest,power[t*BANDS+b]);
    for(const v of bins)if(v>peak)peak=v;
    for(let k=0;k<bassBins;k++)deep[t*bassBins+k]=Math.sqrt(bins[bassFrom+k]);
    if(t%2000===0)onProgress(.8*t/frames);
  }
  peak=Math.sqrt(peak);
  const floor=loudest*1e-8;
  for(let i=0;i<power.length;i++)power[i]=10*Math.log10(Math.max(floor,power[i]));
  // A rise counts against the loudest neighbouring band two frames earlier, so vibrato and slides don't read as hits.
  const all=new Float32Array(frames),high=new Float32Array(frames),bass=new Float32Array(frames),bassSoft=new Float32Array(frames);
  const treble=edges.findIndex(k=>k*sampleRate/FFT_SIZE>=2000);
  for(let t=2;t<frames;t++){
    let sum=0;
    for(let b=0;b<BANDS;b++){
      const p=(t-2)*BANDS,rise=Math.max(0,power[t*BANDS+b]-Math.max(power[p+Math.max(0,b-1)],power[p+b],power[p+Math.min(BANDS-1,b+1)]));
      sum+=rise;if(treble>0&&b>=treble)high[t]+=rise;
    }
    all[t]=sum/BANDS;
    for(let k=0;k<bassBins;k++){const now=deep[t*bassBins+k]/peak,before=deep[(t-2)*bassBins+k]/peak;if(now>before){bass[t]+=now-before;bassSoft[t]+=Math.log1p(75*now)-Math.log1p(75*before);}}
  }
  const [kick,snare]=drumBursts(channels,sampleRate,frames,[[100,300],[1200,5000]]);
  onProgress(1);
  return {all,high,bass,bassSoft,kick,snare};
}
// How far each range of the sound jumps up within 20 ms and drops again within 80.
function drumBursts(channels,sampleRate,frames,ranges){
  const length=channels[0]?.length||0, hop=sampleRate*FRAME, size=2**Math.round(Math.log2(sampleRate*.023));
  const window=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size)), re=new Float64Array(size), im=new Float64Array(size), bins=new Float64Array(size/2);
  const spans=ranges.map(([from,to])=>[Math.round(from/sampleRate*size),Math.min(size/2,Math.round(to/sampleRate*size)+1)]), level=ranges.map(()=>new Float32Array(frames));
  for(let t=0;t<frames;t++){
    channelPower(channels,Math.round(t*hop)-size/2,length,window,re,im,bins);
    spans.forEach(([from,to],r)=>{let sum=0;for(let k=from;k<to;k++)sum+=bins[k];level[r][t]=Math.sqrt(sum);});
  }
  return level.map(x=>x.map((v,t)=>t<2||t+8>=frames?0:Math.max(0,Math.min(v-x[t-2],v-x[t+8]))));
}
// Dance music is made on a grid: one tempo, from the first kick to the last.
// Following it beat by beat goes wrong where the drums drop out, because the
// tracker slides onto whatever still sounds (often a bass halfway between the
// beats) and may stay there. So the whole song is asked first: which tempo, and
// which place in the beat, do its drums agree on? Every beat then sits on that
// one grid, through the breaks too. Returns null when the song doesn't keep one
// tempo (a live drummer, a medley), and pulseBeats below follows it instead.
export function steadyBeats({all,high,bass,bassSoft,kick,snare}){
  const n=all.length;if(n*FRAME<30)return null;   // too short to tell a steady song from a lucky stretch
  // Each part against its own level over the last and next 4 seconds, so a loud chorus doesn't outvote the rest.
  const levelled=x=>{
    const sum=new Float64Array(n+1);for(let i=0;i<n;i++)sum[i+1]=sum[i]+x[i];
    const floor=.25*sum[n]/n+1e-9, out=new Float64Array(n);
    for(let i=0;i<n;i++){const a=Math.max(0,i-400),b=Math.min(n,i+400);out[i]=Math.min(8,x[i]/((sum[b]-sum[a])/(b-a)+floor));}
    return smooth(out,2);
  };
  // The bass, which tells the kick, keeps the song's own loud and quiet: a long
  // break with only a bass note in it must not count as much as the kicks do.
  const plain=x=>{let level=0;for(const v of x)level+=v/n;return smooth(x.map(v=>Math.min(8,v/(level+1e-9))),2);};
  const a=levelled(all), soft=levelled(bassSoft), h=levelled(high), b=plain(bass), drum=plain(kick), clap=smooth(snare,1), deep=plain(bassSoft).map((v,i)=>v+b[i]), low=deep.map((v,i)=>v+KICK_SIDE*drum[i]), moves=deep.map((v,i)=>v+KICK_MOVE*drum[i]), hits=a.map((v,i)=>v+soft[i]+h[i]);
  let best=null;
  for(const period of gridTempos(hits)){const grid=layGrid(period,hits,low,moves,clap);if(!best||grid.score>best.score)best=grid;}
  return best&&best.agree>=STEADY&&best.agree*besideTracker(all,best)>=KEEPS?best:null;
}
// How hard the song is hit on the grid's beats, beside the beats the tracker
// finds by following it: far less when the tempo wanders and the grid doesn't.
// The other side of the beat is as good, for the two may disagree on that.
function besideTracker(all,{beats,bpm}){
  const hit=times=>{let sum=0,count=0;for(const t of times){const i=Math.round(t/FRAME);if(i<3||i+3>=all.length)continue;let top=0;for(let j=i-3;j<=i+3;j++)top=Math.max(top,all[j]);sum+=top;count++;}return sum/Math.max(1,count);};
  return Math.max(hit(beats),hit(beats.map(t=>t+30/bpm)))/(hit(pulseBeats(all).beats)+1e-9);
}
// How much of the song must sit on the grid. The 39 steady tracks measured reach
// .69 to 1, one whose tempo drifts by a few percent .54 at most. Two songs joined
// can land in between; the tracker does no better on those, so either will do.
const STEADY=.62;
// A short song can wander and still mostly agree with a grid, so that share times
// besideTracker must reach this too. Steady songs measure .58 or more;
// most that drift stay under .55, and the rest lose little on the grid.
const KEEPS=.55;
// How much a kick's short burst counts beside the rise of the bass: a little
// when picking the side of the beat, where a plucked bass bursts as well, and
// more when asking whether the track moved, which a held bass note must not say.
const KICK_SIDE=.5, KICK_MOVE=1.5;
// How far the snare must favour every second beat to overrule the bass. Songs
// with a snare on beats 2 and 4 alone measure .7 to 1, dance tracks at most .43.
const BACKBEAT=.55;
// How many beats' worth of kicks a move to another place in the beat must win.
const MOVE=110;
const PACES=[2,...Array.from({length:73},(_,i)=>1.1+i*.025).filter(p=>[1.333,1.5,1.667,2,2.333,2.5,2.667].every(r=>Math.abs(p-r)>.045))];
function layGrid(period,hits,low,moves,clap){
  const n=hits.length, places=Math.round(period), count=Math.floor((n-1)/period), reach=Math.round(places*.13), wrap=j=>(j%places+places)%places;
  const value=(x,q)=>{const i=Math.floor(q);return i>=0&&i+1<n?x[i]+(x[i+1]-x[i])*(q-i):0;};
  // One beat laid over all the others (from beat k0 to k1): how hard each place in it is hit.
  const fold=(x,k0=0,k1=count)=>{const sum=new Float64Array(places);for(let k=k0;k<k1;k++)for(let j=0;j<places;j++)sum[j]+=value(x,(k+j/places)*period);return sum;};
  const highest=(x,c,r)=>{let top=wrap(c);for(let d=-r;d<=r;d++)if(x[wrap(c+d)]>x[top])top=wrap(c+d);return top;};
  // Hip-hop kicks fall anywhere, but its snare marks every second beat. How hard
  // the snare hits on the even beats and on the odd ones, at a place in the beat.
  const secondBeat=(k0,k1,at)=>{
    const sum=[0,0];for(let k=k0;k<k1;k++){let top=0;for(let d=-reach;d<=reach;d++)top=Math.max(top,value(clap,(k+at/places)*period+d));sum[k&1]+=top;}
    return sum;
  };
  // Hi-hats and bass notes fill the other side of the beat and can be louder
  // there; the kick is the hardest rise in the bass, so the bass picks the side,
  // unless a snare on every second beat says otherwise.
  const place=(k0,k1)=>{const hit=fold(hits,k0,k1),kick=fold(low,k0,k1),at=highest(hit,0,places>>1),other=at+(places>>1);
    const [a,b]=secondBeat(k0,k1,at), [c,d]=secondBeat(k0,k1,other), all=(a+b+c+d)/2+1e-9, here=Math.abs(a-b)/all, there=Math.abs(c-d)/all, snare=Math.max(here,there)>=BACKBEAT&&Math.max(here,there)>2*Math.min(here,there);
    return (snare?there>here:kick[highest(kick,other,reach)]>kick[highest(kick,at,reach)])?highest(hit,other,reach):at;
  };
  // A track cut in the middle of a beat carries on from another place. Staying
  // is free; a move must win back MOVE beats' worth of kicks, so a break where
  // only an off-beat bass plays on doesn't move anything.
  const wide=smooth(moves,3);let mean=0;for(const v of wide)mean+=v/n;
  const score=new Float64Array(places), from=[];
  for(let k=0;k<count;k++){
    let top=0;for(let j=1;j<places;j++)if(score[j]>score[top])top=j;
    const back=new Int16Array(places), jump=score[top]-MOVE*mean;
    for(let j=0;j<places;j++){if(k&&jump>score[j]){back[j]=top;score[j]=jump;}else back[j]=j;score[j]+=value(wide,(k+j/places)*period);}
    from.push(back);
  }
  let j=0;for(let q=1;q<places;q++)if(score[q]>score[j])j=q;
  const total=score[j]/count/mean, parts=[];
  for(let k=count-1,end=count;k>=0;k--){const before=k?from[k][j]:-1;if(before!==j){parts.unshift([k,end]);end=k;j=before;}}
  // A part starts where its beats do, so a beat just before the cut isn't counted twice.
  const beats=[], rival=new Float64Array(PACES.length);let x=0,y=0,all=0;const size=16;
  for(const [k0,k1] of parts){
    const at=place(k0,k1);
    for(let k=k0;k<k1||k1===count&&(k+at/places)*period<n-1;k++){const t=(k+at/places)*period*FRAME;if(!beats.length||t-beats.at(-1)>.45*period*FRAME)beats.push(t);}
    // Each stretch of 16 beats is asked alone where its hits are; on a grid they
    // all say here, or the other side of the beat. Another tempo that keeps
    // beating the grid's own, stretch after stretch, counts against it.
    // (Halves and thirds of a beat are the rhythm, not another tempo.)
    for(let k=k0;k+size<=k1;k+=size){
      const start=(k+at/places)*period,i0=Math.round(start),i1=Math.min(n,Math.round(start+size*period));let m=0,own=0;for(let i=i0;i<i1;i++)m+=hits[i]/(i1-i0);
      PACES.forEach((pace,q)=>{
        const [c,s]=wave(hits,i0,i1,2*Math.PI*pace/period,start,m), size=Math.hypot(c,s);
        if(!q){x+=c;y+=s;own=size;all+=size;}else rival[q]+=Math.max(0,size-own);
      });
    }
  }
  all+=Math.max(...rival);
  return {bpm:60/(period*FRAME),beats,agree:all?Math.hypot(x,y)/all:0,score:total,parts:parts.length};
}
// How strongly x[from..to] swings at w radians a frame, counted from frame start.
// The wave is turned a step at a time, which is far quicker than a cosine each.
function wave(x,from,to,w,start,mean=0){
  const cw=Math.cos(w),sw=Math.sin(w);let a=Math.cos(w*(from-start)),b=Math.sin(w*(from-start)),c=0,s=0;
  for(let i=from;i<to;i++){const v=x[i]-mean;c+=v*a;s+=v*b;const next=a*cw-b*sw;b=a*sw+b*cw;a=next;}
  return [c,s];
}
function smooth(x,sigma){
  const n=x.length,width=Math.ceil(3*sigma),w=[],out=new Float64Array(n);let total=0;
  for(let j=-width;j<=width;j++){const v=Math.exp(-.5*(j/sigma)**2);w.push(v);total+=v;}
  for(let i=0;i<n;i++){let sum=0;for(let j=-width;j<=width;j++){const q=i+j;if(q>=0&&q<n)sum+=x[q]*w[j+width];}out[i]=sum/total;}
  return out;
}
// The tempos the song may keep, as frames per beat.
// A beat repeats after one beat, after two and after a bar of four; a wrong
// reading (two thirds of the speed, say) repeats after some of these but not all.
// Half the speed repeats just as well, so the lean is toward dance tempos, 130.
function gridTempos(hits){
  const n=hits.length;let mean=0;for(const x of hits)mean+=x/n;
  const v=hits.map(x=>x-mean), repeat=new Float64Array(490);
  for(let lag=0;lag<repeat.length;lag++){let sum=0;for(let i=0;i+lag<n;i++)sum+=v[i]*v[i+lag];repeat[lag]=sum/(n-lag);}
  const value=x=>{const i=Math.floor(x);return repeat[i]+(repeat[i+1]-repeat[i])*(x-i);};
  let best=0,top=-Infinity;
  for(let bpm=50;bpm<=220;bpm+=.25){
    const lag=60/bpm/FRAME,s=(value(lag)+value(2*lag)+value(4*lag))*Math.exp(-.5*Math.log2(bpm/130)**2);
    if(s>top){top=s;best=lag;}
  }
  if(!(top>0))return [];
  // Over three minutes even a hundredth of a BPM shows, so the period is fitted
  // on the whole song: once as one piece, and once as four that needn't be in
  // step with each other, for a track that was cut in the middle of a beat.
  const quarter=Math.ceil(n/4);
  const fit=p=>{
    let whole=0,apart=0;
    for(const times of [1,2]){
      const w=2*Math.PI*times/p;let cs=0,sn=0;
      for(let q=0;q<4;q++){const [c,s]=wave(v,q*quarter,Math.min(n,(q+1)*quarter),w,0);cs+=c;sn+=s;apart+=Math.hypot(c,s);}
      whole+=Math.hypot(cs,sn);
    }
    return [whole,apart];
  };
  const step=best*best*.1/n, coarse=[];for(let p=best*.985;p<=best*1.015;p+=step)coarse.push([p,fit(p)]);
  const periods=[0,1].map(way=>{
    let [period,most]=coarse.reduce((m,[p,f])=>f[way]>m[1]?[p,f[way]]:m,[best,-1]);const centre=period;
    for(let q=-12;q<=12;q++){const p=centre+q*step/12,f=fit(p)[way];if(f>most){most=f;period=p;}}
    // Producers set whole-number tempos. The fit lands a few hundredths off when
    // the mix changes after the intro, so a whole number that fits as well wins.
    const whole=60/Math.round(60/(period*FRAME))/FRAME;
    return Math.abs(60/(whole*FRAME)-60/(period*FRAME))<.06*(1+way)&&fit(whole)[way]>=.97*most?whole:period;
  });
  return periods[0]===periods[1]?[periods[0]]:periods;
}
export function pulseBeats(pulse){
  const n=pulse.length;let mean=0;for(const v of pulse)mean+=v;mean/=Math.max(1,n);
  let spread=0;for(const v of pulse)spread+=(v-mean)**2;spread=Math.sqrt(spread/Math.max(1,n))||1;
  const env=Float32Array.from(pulse,v=>v/spread);
  // Tempo: the strongest repeat between 50 and 220 BPM, weighted toward 120.
  const minLag=Math.round(60/220/FRAME),maxLag=Math.round(60/50/FRAME),repeat=new Float64Array(maxLag+2);
  for(let lag=minLag;lag<=maxLag+1;lag++){let sum=0;for(let i=0;i+lag<n;i++)sum+=env[i]*env[i+lag];repeat[lag]=sum/Math.max(1,n-lag);}
  let bestLag=Math.round(60/120/FRAME),bestScore=-Infinity;
  for(let lag=minLag+1;lag<maxLag;lag++){
    if(repeat[lag]<repeat[lag-1]||repeat[lag]<repeat[lag+1])continue;
    const bpm=60/(lag*FRAME),score=repeat[lag]*Math.exp(-.5*Math.log2(bpm/120)**2);
    if(score>bestScore){bestScore=score;bestLag=lag;}
  }
  let period=bestLag;
  {const a=repeat[bestLag-1],b=repeat[bestLag],c=repeat[bestLag+1],d=a-2*b+c;if(d<0)period=bestLag+.5*(a-c)/d;}
  // Beats: each frame scores its own (lightly smoothed) pulse plus the best
  // beat one period earlier, penalised for stretching or squeezing the period.
  const sigma=period/32,width=Math.ceil(3*sigma),local=new Float64Array(n);
  for(let i=0;i<n;i++){let sum=0;for(let j=-width;j<=width;j++){const q=i+j;if(q>=0&&q<n)sum+=env[q]*Math.exp(-.5*(j/sigma)**2);}local[i]=sum;}
  // Stiff enough that the beat holds its tempo through a fill instead of drifting off the kick.
  const tight=3000,best=new Float64Array(n),back=new Int32Array(n).fill(-1);
  for(let i=0;i<n;i++){
    let top=0,from=-1;
    for(let j=Math.max(0,Math.round(i-2*period));j<=Math.round(i-period/2);j++){const v=best[j]-tight*Math.log((i-j)/period)**2;if(v>top){top=v;from=j;}}
    best[i]=local[i]+top;back[i]=from;
  }
  let end=n-1;for(let i=Math.max(0,Math.round(n-period));i<n;i++)if(best[i]>best[end])end=i;
  const frames=[];for(let i=end;i>=0;i=back[i])frames.push(i);
  frames.reverse();
  return {bpm:60/(period*FRAME),beats:frames.map(f=>f*FRAME)};
}
// The notes. Just after each attack the sound is split into its pitches, and the
// pitch whose harmonics ring loudest (usually the singer or the lead) is that
// note's pitch, in semitones (MIDI numbers: 60 is middle C). Drum hits have no
// clear pitch and stay unpitched. Across the whole song the same pitches, folded
// into one octave, give its key.
const PITCH_SIZE=4096, PITCH_WINDOW=1024, LOW_NOTE=48, HIGH_NOTE=84, HARMONICS=10;
const hz=note=>440*Math.pow(2,(note-69)/12);
// A short window (93 ms), padded out so peaks can be placed between bins.
function spectrumReader(channels,sampleRate,size=PITCH_WINDOW){
  const length=channels[0]?.length||0, re=new Float64Array(PITCH_SIZE), im=new Float64Array(PITCH_SIZE), mag=new Float64Array(PITCH_SIZE/2);
  const window=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size));
  return time=>{
    channelPower(channels,Math.round(time*sampleRate-size/2),length,window,re,im,mag);
    for(let k=0;k<PITCH_SIZE/2;k++)mag[k]=Math.sqrt(mag[k]);
    return mag;
  };
}
// Only spectral peaks count, each against the level around it, so a loud kick or a wash of noise doesn't read as a note.
function peaks(mag,binHz){
  const out=new Float64Array(mag.length), reach=Math.max(4,Math.round(80/binHz));let top=0;
  for(const v of mag)top=Math.max(top,v);
  for(let k=2;k<mag.length-2;k++){
    if(mag[k]<mag[k-1]||mag[k]<mag[k+1]||mag[k]<top*.01)continue;
    let sum=0,count=0;for(let j=Math.max(0,k-reach);j<=Math.min(mag.length-1,k+reach);j++){sum+=mag[j];count++;}
    const level=sum/count;if(mag[k]>level*1.5)out[k]=mag[k]/top;
  }
  return out;
}
// Where each candidate pitch's harmonics fall, and how much each nearby bin
// counts, depend only on the bin width, so they are worked out once, listed
// by bin: a frame then only visits the few bins that hold a peak.
const harmonicTables=new Map();
function harmonicBins(binHz,bins){
  const key=binHz+'/'+bins;let t=harmonicTables.get(key);
  if(!t){
    const steps=(HIGH_NOTE-LOW_NOTE)*4+1,byBin=Array.from({length:bins},()=>[]);
    for(let s=0;s<steps;s++){
      const f0=hz(LOW_NOTE+s/4);
      for(let h=1;h<=HARMONICS;h++){
        const f=f0*h, from=Math.max(1,Math.floor(f*.9715/binHz)), to=Math.min(bins-1,Math.ceil(f*1.0293/binHz));
        // A harmonic counts most when it sits right on the pitch, less as it drifts up to half a semitone away.
        for(let k=from;k<=to;k++)byBin[k].push(s*HARMONICS+h-1,Math.cos(Math.PI*6*Math.log2(k*binHz/f))**2*Math.pow(.8,h-1));
      }
    }
    const starts=new Uint32Array(bins+1),slot=[],weight=[];
    byBin.forEach((list,k)=>{starts[k]=slot.length;for(let i=0;i<list.length;i+=2){slot.push(list[i]);weight.push(list[i+1]);}});
    starts[bins]=slot.length;
    harmonicTables.set(key,t={steps,starts,slot:Uint32Array.from(slot),weight:Float64Array.from(weight),top:new Float64Array(steps*HARMONICS)});
  }
  return t;
}
// Each candidate pitch scores the loudest peak near each of its harmonics.
function salience(peak,binHz){
  const {steps,starts,slot,weight,top}=harmonicBins(binHz,peak.length), out=new Float64Array(steps);
  top.fill(0);
  for(let k=1;k<peak.length;k++){
    const p=peak[k];if(!p)continue;
    for(let i=starts[k],end=starts[k+1];i<end;i++){const v=p*weight[i];if(v>top[slot[i]])top[slot[i]]=v;}
  }
  for(let s=0;s<steps;s++){let sum=0;for(let h=0;h<HARMONICS;h++)sum+=top[s*HARMONICS+h];out[s]=sum;}
  return out;
}
// The tune, 25 times a second: the loudest pitch wherever one rings out clearly (0 where none does).
export const MELODY_STEP=.04;
export function melodyTrack(channels,sampleRate,onProgress=()=>{}){
  const read=spectrumReader(channels,sampleRate), binHz=sampleRate/PITCH_SIZE, duration=(channels[0]?.length||0)/sampleRate;
  const notes=[];let previous=null,since=9;
  for(let t=0;t*MELODY_STEP<duration;t++){
    const score=salience(peaks(read(t*MELODY_STEP),binHz),binHz);
    let best=0,mean=0;for(let s=0;s<score.length;s++){mean+=score[s];if(score[s]>score[best])best=s;}
    mean/=score.length;since++;
    if(!(score[best]>mean*3)){notes.push(0);continue;}
    // An octave slip is the usual mistake: when the octave nearer the last note rings almost as loud, the melody stays there.
    if(previous!==null&&since<8)for(const octave of [-48,48]){
      const s=best+octave;
      if(s>=0&&s<score.length&&score[s]>=score[best]*.8&&Math.abs(s-previous)<Math.abs(best-previous))best=s;
    }
    previous=best;since=0;notes.push(LOW_NOTE*4+best);
    if(t%500===0)onProgress(t*MELODY_STEP/duration);
  }
  return notes;
}
// A note's pitch is the one held across most of the moment just after it starts; a drum hit or a slide has none.
export function pitchAt(melody,time){
  const from=Math.ceil((time+.04)/MELODY_STEP),to=Math.floor((time+.22)/MELODY_STEP),heard=[];
  for(let i=from;i<=to&&i<melody.length;i++)if(melody[i])heard.push(melody[i]);
  if(heard.length<3)return null;
  heard.sort((a,b)=>a-b);const middle=heard[heard.length>>1];
  return heard.filter(v=>Math.abs(v-middle)<=3).length>=3?middle/4:null;
}
// Where pitchAt finds no clear note (a drum hit, a breath), the tune a little
// either side still says roughly where the melody is; lanes use that.
function tuneAround(melody,time){
  const heard=[];
  for(let i=Math.max(0,Math.ceil((time-.12)/MELODY_STEP));i<=Math.floor((time+.5)/MELODY_STEP)&&i<melody.length;i++)if(melody[i])heard.push(melody[i]);
  if(heard.length<2)return null;
  heard.sort((a,b)=>a-b);const middle=heard[heard.length>>1];
  return heard.filter(v=>Math.abs(v-middle)<=3).length>=2?middle/4:null;
}
const NOTE_NAMES=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
// Temperley's key profiles: how strongly each step of the scale belongs to a major or a minor key.
const PROFILE={major:[5,2,3.5,2,4.5,4,2,4.5,2,3.5,1.5,4],minor:[5,2,3.5,4.5,2,4,2,4.5,3.5,2,1.5,4]};
export function songKey(channels,sampleRate){
  const read=spectrumReader(channels,sampleRate), binHz=sampleRate/PITCH_SIZE, duration=(channels[0]?.length||0)/sampleRate, chroma=new Float64Array(12);
  for(let time=0;time<duration-.2;time+=.25){
    const peak=peaks(read(time),binHz);
    for(let k=Math.ceil(65/binHz);k<Math.min(peak.length,2100/binHz);k++)if(peak[k])chroma[((Math.round(12*Math.log2(k*binHz/440))+69)%12+12)%12]+=peak[k];
  }
  const correlate=(a,b)=>{const ma=a.reduce((s,v)=>s+v,0)/12,mb=b.reduce((s,v)=>s+v,0)/12;let ab=0,aa=0,bb=0;for(let i=0;i<12;i++){ab+=(a[i]-ma)*(b[i]-mb);aa+=(a[i]-ma)**2;bb+=(b[i]-mb)**2;}return aa&&bb?ab/Math.sqrt(aa*bb):0;};
  let key={tonic:0,mode:'major',fit:-2};
  for(const mode of ['major','minor'])for(let tonic=0;tonic<12;tonic++){
    const fit=correlate(chroma,Array.from({length:12},(_,i)=>PROFILE[mode][(i-tonic+12)%12]));
    if(fit>key.fit)key={tonic,mode,fit};
  }
  return {tonic:key.tonic,mode:key.mode,name:NOTE_NAMES[key.tonic],fit:Math.round(key.fit*100)/100};
}
export function trackBeats(analysis){
  if(analysis.beats?.length)return {bpm:analysis.tempo??analysis.bpm,beats:analysis.beats};
  // Songs analysed before the spectral pulse existed: rebuild a pulse from their detected attacks.
  const events=analysis.events||[], duration=analysis.duration||((events.at(-1)?.time||0)+1);
  const n=Math.max(2,Math.ceil(duration/FRAME)+2), env=new Float32Array(n);
  for(const event of events){
    const at=Math.round(event.time/FRAME);
    [.25,.6,1,.6,.25].forEach((w,i)=>{const k=at+i-2;if(k>=0&&k<n)env[k]+=w*Math.max(.05,event.strength??1);});
  }
  return pulseBeats(env);
}

// A stretch where the song's hits keep landing halfway between the beats (the
// beat tracker locked onto the off-beat after a break) moves over by half a
// beat. Bass hits count a little more, since the kick marks the beat. Only a
// clear, lasting difference counts: at least 8 beats, 1.3 times as many hits.
// The beat count stays the same, so the bars line up as before.
export function rephase(beats,events,beat){
  const fit=t=>{let v=0;for(let i=firstFrom(events,t-.06);i<events.length&&events[i].time<=t+.06;i++){const e=events[i];v+=e.strength*(e.band===0?1.5:1)*Math.exp(-.5*((e.time-t)/.025)**2);}return v;};
  const mid=k=>beats[k]+((beats[k+1]??beats[k]+beat)-beats[k])/2;
  const on=beats.map(fit), off=beats.map((_,k)=>fit(mid(k))), reach=8;
  const flip=beats.map((_,k)=>{let a=0,b=0;for(let j=Math.max(0,k-reach);j<=Math.min(beats.length-1,k+reach);j++){a+=on[j];b+=off[j];}return b>0&&b>1.3*a;});
  for(let k=0;k<flip.length;){let j=k;while(j<flip.length&&flip[j]===flip[k])j++;if(flip[k]&&j-k<reach)flip.fill(false,k,j);k=j;}
  if(!flip.includes(true))return beats;
  // Moving over leaves a beat and a half at the start of the stretch, filled
  // with one beat, and half a beat at its end, where the next beat goes.
  const out=[], at=t=>out.push(Math.round(t*1000)/1000);let filled=false;
  beats.forEach((time,k)=>{
    if(flip[k]&&!flip[k-1]){filled=k>0;if(filled)at((beats[k-1]+mid(k))/2);}
    if(!flip[k]&&flip[k-1]&&filled)return;
    at(flip[k]?mid(k):time);
  });
  return out;
}
// Events are in time order, so a binary search finds the first one at or after a time.
function firstFrom(events,time){let lo=0,hi=events.length;while(lo<hi){const mid=(lo+hi)>>1;if(events[mid].time<time)lo=mid+1;else hi=mid;}return lo;}
// The real sound that marks a moment: the strongest attack within a short window of it.
function nearFinder(events){
  return (time,window)=>{
    let pick=null;
    for(let i=firstFrom(events,time-window);i<events.length&&events[i].time<=time+window;i++){
      const event=events[i];
      if(!pick||event.strength>pick.strength*1.25||(event.strength>=pick.strength*.8&&Math.abs(event.time-time)<Math.abs(pick.time-time)))pick=event;
    }
    return pick;
  };
}

// The song's map, beat by beat: where each beat falls, which beat starts the
// bar, and how hard each bar hits (0 calm, 1 groove, 2 peak) compared with the
// rest of the same song. Charts and the highway's pulse both follow it.
export function beatMap(analysis){
  const {bpm,beats}=trackBeats(analysis), beat=60/bpm, events=analysis.events||[], near=nearFinder(events);
  // The downbeat is the beat of the bar the bass lands on most.
  const bassOn=[0,0,0,0];
  beats.forEach((time,k)=>{const e=near(time,.07);if(e&&e.band===0)bassOn[k%4]+=e.strength;});
  const downbeat=bassOn.indexOf(Math.max(...bassOn)), barOf=k=>Math.floor((k-downbeat)/4);
  // How hard a bar hits: the attack strength heard around each of its beats.
  const totals=new Map();
  beats.forEach((time,k)=>{
    let sum=0;for(let i=firstFrom(events,time-2*beat);i<events.length&&events[i].time<=time+2*beat;i++)sum+=events[i].strength;
    const bar=totals.get(barOf(k))||{sum:0,count:0};bar.sum+=sum;bar.count++;totals.set(barOf(k),bar);
  });
  const sorted=[...totals.values()].map(bar=>bar.sum/bar.count).sort((a,b)=>a-b), q=p=>sorted[Math.floor(p*(sorted.length-1))]??0;
  // Compared with the song's own quiet and loud ends, so a long verse stays calm and a long chorus stays a peak.
  const floor=q(.1), roof=q(.9), calm=floor+(roof-floor)*.35, peak=floor+(roof-floor)*.68, even=roof-floor<q(.5)*.25;
  const raw=[...totals.keys()].map(b=>{const bar=totals.get(b),v=bar.sum/bar.count;return even?1:v<=calm?0:v>=peak?2:1;});
  return {bpm,beat,beats,downbeat,...songShape(beats,events,barOf,raw,even)};
}

// The song's shape on top of those levels. One odd bar no longer flips a
// section, and the drops are found: the bar where the song comes back hard
// after something quieter. Per beat: its level, the step of the build-up it is
// in (0 to 3, the last bar before a drop is 3) and the bar of the burst after
// the drop (0 or 1), else -1. `rests` are the beats a calm phrase ends on.
function songShape(beats,events,barOf,raw,even){
  const first=barOf(0), count=raw.length, hit=new Array(count).fill(0), low=new Array(count).fill(0);
  let k=0;
  for(const e of events){
    while(k+1<beats.length&&beats[k+1]<=e.time+.03)k++;
    hit[barOf(k)-first]+=e.strength;if(e.band===0)low[barOf(k)-first]+=e.strength;
  }
  // Per beat heard, so a song that starts in the middle of a bar does not seem to start quietly.
  const size=new Array(count).fill(0);beats.forEach((_,j)=>{size[barOf(j)-first]++;});
  for(let i=0;i<count;i++){hit[i]/=size[i]||1;low[i]/=size[i]||1;}
  const rel=x=>{const top=[...x].sort((a,b)=>a-b)[Math.floor(.9*(count-1))]||1;return x.map(v=>v/top);};
  const mean=(x,from,to)=>{let sum=0;for(let i=from;i<to;i++)sum+=x[i];return sum/Math.max(1,to-from);};
  const all=rel(hit), bass=rel(low), power=all.map((v,i)=>.7*v+.3*bass[i]);
  const found=[];
  if(!even)for(let i=2;i<=count-4;i++){
    const before=mean(power,Math.max(0,i-4),i), after=mean(power,i,i+4), jump=power[i]-power[i-1];
    if(after>.6&&after-before>.25&&jump>.12)found.push({i,score:after-before+jump});
  }
  const drops=[];
  for(const {i} of found.sort((a,b)=>b.score-a.score||a.i-b.i))if(drops.every(d=>Math.abs(d-i)>=8))drops.push(i);
  drops.sort((a,b)=>a-b);
  let level=raw.slice();
  const middle=(a,b,c)=>Math.max(Math.min(a,b),Math.min(Math.max(a,b),c));
  // With no drop there are no sections to steady: the song keeps its own levels.
  if(drops.length)for(let pass=0;pass<2;pass++)level=level.map((v,i)=>i===0||i===count-1||drops.includes(i)||drops.includes(i+1)?v:middle(level[i-1],v,level[i+1]));
  const build=new Array(count).fill(-1), burst=new Array(count).fill(-1);
  drops.forEach((d,n)=>{
    for(let i=d;i<Math.min(count,d+4);i++)level[i]=2;
    burst[d]=0;burst[d+1]=1;
    for(let i=d-1;i>=Math.max(1,d-4,n?drops[n-1]+4:0)&&(i>=d-2||level[i]<2);i--){build[i]=3-(d-1-i);level[i]=Math.min(level[i],1);}
  });
  const rests=[], beatOf=new Map();beats.forEach((_,j)=>{const b=barOf(j)-first;if(!beatOf.has(b))beatOf.set(b,j);});
  for(let i=0;i<count;){
    if(level[i]||build[i]>=0){i++;continue;}
    let j=i;while(j<count&&!level[j]&&build[j]<0)j++;
    if(j-i>=3)for(let b=i+4;b<=j+1;b+=4){const end=Math.min(b,j);if(end<count)rests.push(beatOf.get(end));}
    i=j;
  }
  const perBeat=x=>beats.map((_,j)=>x[barOf(j)-first]);
  return {levels:perBeat(level),build:perBeat(build),burst:perBeat(burst),drops:drops.map(d=>beatOf.get(d)),rests};
}

// How each difficulty fills a beat at each level: [play every n-th beat, notes per beat].
// Easy doubles the spacing when the beats come faster than it allows, so it keeps a steady pulse.
const PLAN={easy:[[4,1],[2,1],[1,1]],normal:[[2,1],[1,1],[1,2]],hard:[[1,1],[1,4],[1,4]]};
// The four bars before a drop get busier bar by bar, then stop for a breath (in beats) right before it.
const BUILD={easy:[[4,1],[2,1],[2,1],[1,1]],normal:[[2,1],[1,1],[1,1],[1,2]],hard:[[1,1],[1,2],[1,2],[1,4]]};
const BREATH={easy:2,normal:2,hard:1};
// A calm phrase ends in a rest of this many beats, and nobody waits longer than REST seconds for a note.
const PAUSE={easy:8,normal:6,hard:5}, REST=3;
const GAP={easy:.45,normal:.2,hard:.1};

export function makeAudioChart(analysis,difficulty='easy'){
  const map=beatMap(analysis), {beat,beats,levels,downbeat,build,burst,drops,rests}=map, events=analysis.events||[], near=nearFinder(events);
  const plan=PLAN[difficulty]||PLAN.easy, gap=GAP[difficulty]||GAP.easy, easy=difficulty==='easy', hard=difficulty==='hard';
  const strengths=events.map(e=>e.strength).sort((a,b)=>a-b), strong=p=>strengths[Math.floor(p*(strengths.length-1))]??0;
  const accent=strong(.5), sharp=strong(.6), end=analysis.duration-.25;
  const window=Math.max(.04,Math.min(.07,beat*.12)), heard=beats.map(time=>!!near(time,window));
  // The beat is really there: at least three of the four beats around this one have their own attack.
  // On a steady grid the beat is known even where nothing hits it, so a break
  // keeps its pulse too, as long as the music itself goes on.
  const even=analysis.duration>=30&&beats.filter((time,k)=>k&&Math.abs(time-beats[k-1]-beat)<.003).length>=beats.length-8;
  const sounding=time=>{const i=firstFrom(events,time);return i>0&&i<events.length&&time-events[i-1].time<2*beat&&events[i].time-time<2*beat;};
  const steady=k=>[k-2,k-1,k+1,k+2].filter(j=>heard[j]).length>=3||even&&sounding(beats[k]);
  // Every note sits on a beat, or a step of one, and on the real sound there;
  // calm bars thin out, peak bars add off-beats, so the chart rises and falls with the song.
  // A planned beat is not skipped while the beat goes on: with no clear hit on
  // it, the note goes right on the beat, so the taps keep the song's pulse.
  const picked=[];
  beats.forEach((time,k)=>{
    const level=levels[k], rising=build[k], hot=burst[k], [plain,steps]=rising>=0?BUILD[difficulty in BUILD?difficulty:'easy'][rising]:plan[level];
    // Even Easy gets every beat in the first bar of a drop, unless the song is too fast for it.
    const bar=((k-downbeat)%4+4)%4, rush=easy&&hot===0&&beat>=.36, every=easy&&!rush&&plain*beat<gap?2*plain:plain;
    if(((k-downbeat)%every+every)%every)return;
    // The breath before a drop stays empty, unless the wait would get too long; then only the beat itself plays.
    const drop=drops.find(d=>d>k&&d-k<=(BREATH[difficulty]||BREATH.easy)), hush=drop!==undefined;
    if(hush&&picked.length&&beats[drop]-picked.at(-1).event.time<=REST)return;
    const span=(beats[k+1]??time+beat)-time;
    for(let step=0;step<(hush?1:steps);step++){
      const slot=time+span*step/steps, onBeat=step===0;
      let event=near(slot,onBeat?Math.max(.04,Math.min(.07,beat*.12)):Math.min(.05,span/steps*.3));
      if(!event&&onBeat&&steady(k))event={time:slot,strength:0,band:1,sustain:0};
      // The drop itself always has its note: on the nearest sound, or else right on the beat.
      if(!event&&onBeat&&hot===0&&bar===0)event=near(slot,beat*.25)||{time:slot,strength:0,band:1,sustain:0};
      // A build-up, and Hard's drop, keep their half-beats going where no single sound marks them.
      if(!event&&step*2===steps&&(rising>=0||hard&&hot>=0)&&even&&sounding(slot))event={time:slot,strength:0,band:1,sustain:0};
      if(!event||event.time<.04||event.time>end)continue;
      if(steps===4&&step%2&&event.strength<(hard&&level===2?accent:sharp))continue;
      // Between the beats, Normal only takes the strong hits.
      if(!hard&&!onBeat&&event.strength<sharp&&rising<0&&hot!==0)continue;
      // A half-beat that leaves no room for the next beat gives way to it.
      if(!hard&&!onBeat&&beats[k+1]!==undefined&&(near(beats[k+1],window)?.time??beats[k+1])-event.time<gap)continue;
      const last=picked.at(-1);
      if(last&&(event===last.event||event.time-last.event.time<(rush?.34:gap)))continue;
      picked.push({event,k,bar,level,onBeat,hot});
    }
  });
  // Rests: the notes at the end of each calm phrase are left out.
  const clear=(k,span)=>{
    const at=beats[k], j=picked.findIndex(note=>note.event.time>=at-window-.001);
    if(j<1||picked[j].event.time-at>beat)return;
    let i=j;while(i>1&&picked[i-1].event.time>=at-span*beat-.05&&picked[j].event.time-picked[i-2].event.time<=REST)i--;
    picked.splice(i,j-i);
  };
  for(const k of rests)clear(k,(PAUSE[difficulty]||PAUSE.easy));
  // Where the plan left a longer hole while the music goes on, the beat itself fills it in.
  for(let i=1;i<picked.length;i++){
    const from=picked[i-1], to=picked[i].event.time;
    if(to-from.event.time<=REST+.2)continue;
    let best=null;
    for(let k=from.k+1;k<beats.length&&beats[k]-from.event.time<=REST&&to-beats[k]>=.6;k++){
      const event=near(beats[k],Math.max(window,beat*.25))||(even&&sounding(beats[k])?{time:beats[k],strength:0,band:1,sustain:0}:null), bar=((k-downbeat)%4+4)%4;
      if(event&&event.time-from.event.time>=.6&&(!best||bar%2===0||best.bar%2))best={event,k,bar,level:levels[k],onBeat:true,hot:burst[k]};
    }
    if(best)picked.splice(i,0,best);
  }
  // Big hits get a second lane: the first downbeat of a peak, then downbeats
  // while the peak lasts. Hard also doubles strong bass on beat 3 of a peak,
  // and loud downbeats in the groove.
  picked.forEach(note=>{
    const {event,k,bar,level,onBeat,hot}=note;
    // The drop itself: two lanes on every beat of its first bar on Hard, on 1 and 3 on Normal, then easing off.
    if(!easy&&hot>=0&&onBeat&&event.strength>0&&(hot===0?hard||bar%2===0:bar===0||hard&&bar===2)){note.chord=true;return;}
    if(easy||level<(hard?1:2)||!onBeat||event.strength<accent)return;
    const drop=levels[Math.max(0,k-4)]<2, barIndex=Math.floor((k-downbeat)/4);
    note.chord=level<2?bar===0&&event.strength>=sharp:bar===0&&(drop||hard||barIndex%2===0)||hard&&bar===2&&event.band===0;
  });
  // In a calm bar, a sustained first beat becomes a long note that takes over the beat after it.
  if(!easy)for(let i=0;i<picked.length-1;i++){
    const note=picked[i];
    if(note.level===0&&note.bar===0&&note.onBeat&&!note.chord&&(note.event.sustain??0)>=.75*beat&&picked[i+1].event.time-note.event.time<1.1*beat)picked.splice(i+1,1);
  }
  // Long notes ride sustained sounds when there is room before the next note.
  let sinceHold=9;
  picked.forEach((note,i)=>{
    const room=(picked[i+1]?.event.time??analysis.duration)-note.event.time;
    const length=Math.min(2*beat,room-(easy?.4:.25),analysis.duration-note.event.time-.1);
    note.hold=!note.chord&&room>=1.5*beat&&(note.event.sustain??0)>=.75*beat&&(note.level===0?note.bar===0||sinceHold>=2:sinceHold>=4)&&length>=Math.max(.3,.6*beat);
    note.length=note.hold?length:0;sinceHold=note.hold?0:sinceHold+1;
  });
  // Lanes follow the tune like keys on a piano: a step up moves right, a step
  // down moves left, a repeated note stays where it is. Each bar is laid out
  // from its own notes, so music that comes back plays the same way again:
  // the bar's moves are worked out first, then the whole shape slides along
  // the keys to sit where the bar's pitch sits in the song, carrying on from
  // the bar before when the tune steps across. A bar that spans more than
  // four keys takes its leaps one key at a time, or failing that is laid out
  // in halves. Notes with no clear pitch
  // (drums) walk on in the tune's last direction; a note repeated too fast
  // for one finger alternates with the key beside it, and one sung over and
  // over moves along in pairs. A bar with the same
  // rhythm and the same notes as one before it copies that bar's lanes.
  const tune=picked.map(({event})=>event.pitch??(analysis.melody?pitchAt(analysis.melody,event.time)??tuneAround(analysis.melody,event.time):null));
  const known=tune.filter(p=>p!==null).sort((a,b)=>a-b), low=known[Math.floor(known.length*.1)]??60, high=Math.max(low+5,known[Math.floor(known.length*.9)]??65);
  const moveBetween=(j,i,last)=>{
    const a=tune[j],b=tune[i],apart=picked[i].event.time-picked[j].event.time;
    if(a===null||b===null)return last||1;
    const step=b-a;
    if(Math.abs(step)<.75)return apart<.2?(last>0?-1:1):0;
    return Math.sign(step)*(Math.abs(step)>=4.5&&apart>=.3?2:1);
  };
  const lanes=new Array(picked.length),used=[0,0,0,0];
  // How much more than its share each lane has had so far, so new bars lean toward the quieter keys.
  const crowding=keys=>{const total=used[0]+used[1]+used[2]+used[3];return total?keys.reduce((sum,l)=>sum+used[l]/total-.25,0)/keys.length*4:0;};
  // A note sung over and over is played twice on a key, then twice on the key beside it.
  const outline=(items,most)=>{const shape=[0];let last=0,held=false;for(let q=1;q<items.length;q++){let m=Math.max(-most,Math.min(most,moveBetween(items[q-1],items[q],last)));if(m===0&&held){m=last>0?-1:1;held=false;}else held=m===0;if(m)last=m;shape.push(shape[q-1]+m);}return shape;};
  const layOut=(items,before)=>{
    let shape=outline(items,2);if(Math.max(...shape)-Math.min(...shape)>3)shape=outline(items,1);
    const lo=Math.min(...shape),hi=Math.max(...shape);
    if(hi-lo>3){const half=items.length>>1;layOut(items.slice(0,half),before);layOut(items.slice(half),items[half-1]);return;}
    const sung=items.map(i=>tune[i]).filter(p=>p!==null), centre=sung.length?(sung.reduce((a,b)=>a+b,0)/sung.length-low)/(high-low)*3:1.5;
    const into=before===undefined||tune[before]===null||tune[items[0]]===null?null:lanes[before]+moveBetween(before,items[0],0)-shape[0];
    let best=null,bestScore=Infinity;
    for(let o=-lo;o<=3-hi;o++){const score=Math.abs(o+(lo+hi)/2-centre)+(into===null?0:2*Math.abs(o-into))+4*crowding(shape.map(x=>o+x));if(score<bestScore-1e-9){best=o;bestScore=score;}}
    items.forEach((i,q)=>{lanes[i]=best+shape[q];used[lanes[i]]++;});
  };
  const bars=[];picked.forEach((note,i)=>{const b=Math.floor((note.k-downbeat)/4);if(bars.at(-1)?.bar!==b)bars.push({bar:b,items:[]});bars.at(-1).items.push(i);});
  // The earlier bar's lanes must still rise and fall with this bar's own tune.
  const sameMusic=(a,b)=>{
    if(a.rhythm!==b.rhythm)return false;let both=0,same=0,steps=0,along=0;
    a.items.forEach((i,q)=>{const x=tune[i],y=tune[b.items[q]];if(x!==null&&y!==null){both++;if(Math.abs(x-y)<1)same++;}});
    for(let q=1;q<a.items.length;q++){const x=tune[a.items[q-1]],y=tune[a.items[q]];if(x===null||y===null||Math.abs(y-x)<.75)continue;steps++;if(Math.sign(lanes[b.items[q]]-lanes[b.items[q-1]])===Math.sign(y-x))along++;}
    return same>=both*.6&&along>=steps*.85;
  };
  bars.forEach((group,g)=>{
    const start=beats[downbeat+4*group.bar]??picked[group.items[0]].event.time;
    group.rhythm=group.items.map(i=>Math.round((picked[i].event.time-start)/beat*4)).join();
    const earlier=bars.slice(0,g).reverse().find(other=>sameMusic(group,other));
    if(earlier)group.items.forEach((i,q)=>{lanes[i]=lanes[earlier.items[q]];used[lanes[i]]++;});
    else layOut(group.items,g?bars[g-1].items.at(-1):undefined);
  });
  // A lane still busy (just played, or held) hands the note to the nearest open lane.
  const free=[-9,-9,-9,-9], notes=[];
  picked.forEach(({event,chord,hold,length},i)=>{
    const time=event.time, open=l=>time-free[l]>=.18, want=lanes[i];
    const pick=open(want)?want:[0,1,2,3].filter(open).sort((a,b)=>Math.abs(a-want)-Math.abs(b-want)||Math.abs(a-1.5)-Math.abs(b-1.5))[0]??want;
    const add=l=>{notes.push({lane:l,time,type:hold?'hold':'tap',duration:hold?length:0,status:'pending'});free[l]=time+(hold?length:0);};
    add(pick);
    // A big hit adds the key two along, like a chord under the hand.
    if(chord){const second=[pick<2?pick+2:pick-2,pick<2?pick+3:pick-3,pick<2?pick+1:pick-1].find(l=>l>=0&&l<4&&open(l));if(second!==undefined)add(second);}
  });
  return notes.sort((a,b)=>a.time-b.time||a.lane-b.lane).map((note,id)=>({id,...note}));
}
