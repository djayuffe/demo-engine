#version 410 core
in vec2 uv;
out vec4 FragColor;
uniform sampler2D uScene;
uniform vec2 uResolution;
uniform float uTime;
uniform float uMusicLevel;
// Kept for custom shader compatibility; standard effects use the shared beat envelope.
uniform float uBpm;
uniform vec4 uBeatDrive; // shared pulse, flash, bass, phase
// 1.0 when a logo backdrop is in uScene (logo mode): skip the procedural
// background and reduce the scene gain so the logo isn't washed out.
uniform float uHasLogo;
// --no-post: skip the whole FX chain. Just tone-map the captured HDR buffer and
// output it (the 3D + logo are still composited; only the screen-space FX,
// procedural background, and grain are skipped). This is the fast/debug path.
uniform float uBypass;
// Logo card visibility 0..1 (drives the time-driven logo show): the art background and
// screen-space warps fade IN as the logo fades OUT, so the black breaks are not empty.
uniform float uLogoVis;
// Demo-wide strength of the signature look (art background, wild warps, lensing, SDF sculpture,
// holographic stripes): 1 = full, 0 = clean wires only. Folded into hasLogo so every gated term obeys it.
uniform float uFxAmount;
// 1 while a golden-glimmer scene is on: gold-tinted streaks plus vertical streaks (cross glints),
// a quieter art background and a warm grade.
uniform float uGold;
// Clean-composition scenes retain bloom/background/gloss but disable spatial
// warps and transition smears that would destroy deliberate model silhouettes.
uniform float uClean;
uniform float uC64;
// Dedicated optical response for the GPU wire materials: 5 = spectral prism,
// 6 = photon lens. These remain independent of the global distortion controls.
uniform float uMaterialMode;
uniform sampler2D uArt;   // the art pass (half resolution), see art.frag
uniform float uArtOn;
// Selected background style (0 = classic). Styled backgrounds keep their own palette: the hue drift,
// solarize and posterize grade is mostly held back so a pink synthwave sun stays pink.
uniform float uBgStyle;
uniform vec2 uPointer;   // -1..1, y up
uniform float uPulse;    // click shockwave 1 -> 0
uniform vec2 uCut;       // scene transition: x = entry (1 at the cut -> 0), y = exit (0 -> 1 into the cut)
uniform float uGloss;    // gloss layer (specular sweep + star glints) on/off
uniform float uDepth;    // independent depth-mote layer on/off
uniform sampler2D uBloom;

#include "lib/common.glsl"
#include "lib/depth_layers.glsl"

const vec3 C64_PALETTE[16]=vec3[16](
  vec3(0),vec3(1),vec3(129,51,56)/255.,vec3(117,206,200)/255.,
  vec3(142,60,151)/255.,vec3(86,172,77)/255.,vec3(46,44,155)/255.,vec3(237,241,113)/255.,
  vec3(142,80,41)/255.,vec3(85,56,0)/255.,vec3(196,108,113)/255.,vec3(74)/255.,
  vec3(123)/255.,vec3(169,255,159)/255.,vec3(112,109,235)/255.,vec3(178)/255.);
const float C64_LUMA[16]=float[16](0.,1.,.2937,.7008,.3721,.5312,.2245,.8832,
                                            .3690,.2286,.5290,.2902,.4824,.8562,.4873,.6980);
vec3 c64Color(int i){return C64_PALETTE[clamp(i,0,15)];}
vec3 rgbToPal(vec3 c){
  return vec3(dot(c,vec3(.299,.587,.114)),dot(c,vec3(-.14713,-.28886,.436)),dot(c,vec3(.615,-.51499,-.10001)));
}
vec3 palToRgb(vec3 c){
  return vec3(c.x+1.13983*c.z,c.x-.39465*c.y-.58060*c.z,c.x+2.03211*c.y);
}
vec3 nearestC64(vec3 c){
  vec3 best=c64Color(0);float distanceBest=1e9;
  float targetLuma=dot(c,vec3(.299,.587,.114));
  for(int i=0;i<16;i++){
    vec3 candidate=c64Color(i),delta=c-candidate;
    float luma=targetLuma-C64_LUMA[i];
    float distanceNow=dot(delta,delta)*.45+luma*luma*1.55;
    if(distanceNow<distanceBest){distanceBest=distanceNow;best=candidate;}
  }
  return best;
}
float bayer4(ivec2 p){
  const float matrix[16]=float[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return matrix[(p.x&3)+(p.y&3)*4]/16.-.5;
}

void main(){
  // --no-post fast path: sample the captured frame, ACES tone-map it (the buffer
  // is HDR float, so it needs SOME tone map to be visible), output. Skips every
  // FX (no UV warps, no procedural background, no grain, no bloom taps).
  if(uBypass>.5){
    vec3 c=texture(uScene,uv).rgb;
    FragColor=vec4(pow(aces(c*1.25*(1.+.45*uBeatDrive.y)),vec3(.4545)),1.0);
    return;
  }
  vec2 px=1.0/max(uResolution,vec2(1));
  // Cropped PAL display raster: a 320x200 VIC-II active screen sits inside a
  // 384x272 visible frame. Keeping the border separate is essential—the C64
  // did not simply stretch its bitmap over the whole television picture.
  vec2 tubeP=uv*2.-1.;
  vec2 tubeUv=.5+.5*tubeP*(1.+.028*dot(tubeP,tubeP));
  float tubeMask=step(0.,tubeUv.x)*step(tubeUv.x,1.)*step(0.,tubeUv.y)*step(tubeUv.y,1.);
  vec2 c64Raster=tubeUv*vec2(384.,272.);
  vec2 c64ActiveUv=(c64Raster-vec2(32.,36.))/vec2(320.,200.);
  float c64Line=floor(c64Raster.y);
  float timebase=(hash(vec2(c64Line,floor(uTime*50.)))-.5)*.22;
  c64ActiveUv.x+=timebase/320.;
  // Raster interrupt scroll: six independently timed character-row bands.
  // Each register write is quantized to a VIC-II character-clock step (8 px).
  float band=floor(clamp(c64ActiveUv.y,0.,.999)*6.);
  float scrollClock=floor(uTime*50.+band*3.);
  float scrollCells=mod(floor(2.+sin(uTime*.73+band*1.7)*2.+uBeatDrive.x*1.5),8.);
  c64ActiveUv.x+=scrollCells*8./320.;
  vec2 c64Max=vec2(1.)-1./vec2(320.,200.);
  vec2 c64Sample=(floor(clamp(c64ActiveUv,vec2(0.),c64Max)*vec2(320.,200.))+.5)/vec2(320.,200.);
  vec2 baseUv=uC64>.5?c64Sample:uv;
  vec2 p=(baseUv*2.-1.)*vec2(uResolution.x/max(uResolution.y,1.),1.);
  float beat=uBeatDrive.x;
  float mlev=uMusicLevel;
  // 1.0 when a logo backdrop is in uScene (logo mode): the logo is a real
  // 0-1 picture, so screen-space UV warps (lensing/shockwave/barrel/CA) would
  // smear it into an unrecognizable smudge. Compute this BEFORE the warps so
  // they can be gated off.
  float hasLogo=max(step(.5,uHasLogo)*clamp(uLogoVis,0.,1.),1.0-clamp(uFxAmount,0.,1.));
  float calm=max(hasLogo,max(clamp(uGold,0.,1.),clamp(uClean,0.,1.)));

  // --- Screen-space UV warps (applied to the scene sample) -------------------
  // These displace the sampling UV. They look great on a wireframe-on-black
  // but destroy a photographic logo, so every warp is multiplied by
  // (1.0-hasLogo) — a no-op in logo mode.
  vec2 suv=baseUv;
  float prismMode=1.0-step(.5,abs(uMaterialMode-5.0));
  float photonMode=1.0-step(.5,abs(uMaterialMode-6.0));
   // 1) Gravitational lensing: true 1/r^2 central magnification.
   // Clamp the displaced UV to [0,1] — near the center the magnification can
   // push it well outside the buffer, which would sample clamped black borders.
   { vec2 cp=suv-.5; float rr=max(length(cp),.035);
     float lens=(.35+.65*beat)*pow(1.0-calm,3.0);
     suv=clamp(.5+cp*(1.0+lens*.035/(rr*rr)),0.0,1.0); }
  // 2) Refractive shockwave ring: a Gaussian ring that displaces the image.
  { float shock=fract(uTime*.145);
    float r=length(suv-.5);
    float ring=exp(-deSquare((r-shock*.72)/.025));
    suv=.5+(suv-.5)*(1.0-ring*.09*(.5+mlev)*(1.0-calm)); }
  // 3) Barrel/lens breathing (pulse-driven).
  { vec2 bp=suv-.5; float r2=dot(bp,bp);
    suv=.5+bp*(1.0+(.02+.05*beat)*r2*(1.0-calm)); }

  // The photon material gets a restrained annular gravitational lens. Unlike
  // the general scene warp this is localized around the photon orbit, so the
  // rest of the composed model stays crisp and stable.
  { vec2 lensP=(suv-.5)*vec2(uResolution.x/max(uResolution.y,1.),1.);
    float lensR=length(lensP);
    float orbit=.215+.004*sin(uTime*.72);
    float annulus=exp(-deSquare((lensR-orbit)/.030));
    float deflect=(.0015+.0035*beat+.0015*mlev)*annulus*photonMode;
    suv=clamp(suv-normalize(lensP+vec2(1e-5))*deflect,0.,1.); }


  // --- Wild shader events: one warp at a time, picked every 6 s with a smooth envelope ----
  float wslot=floor(uTime/6.0);
  int wid=int(hash(vec2(wslot,7.3))*7.0);
  float wenv=pow(sin(3.14159265*fract(uTime/6.0)),.7)*(1.0-calm);
  float wamt=wenv*(.55+.45*beat+.4*mlev);
  { vec2 wp=suv-.5;float wr=length(wp);
    if(wid==0){ float a=wamt*2.4*exp(-wr*2.6);float c0=cos(a),s0=sin(a);suv=.5+mat2(c0,-s0,s0,c0)*wp; }            // swirl / twirl
    else if(wid==1){ suv+=normalize(wp+1e-4)*sin(wr*38.-uTime*7.)*.012*wamt; }                                       // radial ripples
    else if(wid==2){ float ka=atan(wp.y,wp.x),seg=6.2831853/6.;ka=abs(mod(ka,seg)-seg*.5);suv=mix(suv,.5+vec2(cos(ka),sin(ka))*wr,min(wamt,1.)); }  // kaleidoscope fold
    else if(wid==3){ float cells=mix(900.,60.,min(wamt,1.));suv=mix(suv,(floor(suv*cells)+.5)/cells,min(wamt,1.)); }   // mosaic crunch
    else if(wid==4){ vec2 bk=floor(suv*vec2(14.,9.));float hb=hash(bk+floor(uTime*9.));suv.x+=(step(.82,hb)*(hb-.9)*.9)*wamt; }  // datamosh block shift
    else if(wid==5){ suv+=vec2(sin(suv.y*18.+uTime*3.),cos(suv.x*16.-uTime*2.6))*.014*wamt; }                       // liquid wobble
    else { suv=mix(suv,.5+vec2(wp.x,abs(wp.y))*vec2(1.,1.),min(wamt,1.)*.8); }                                     // mirror horizon
    suv=clamp(suv,0.0,1.0); }
  // The wires are the middle depth plane: they slide a little with the pointer, between the background
  // (which moves per layer) and the depth motes in front.
  suv=clamp(suv-uPointer*.014*(1.0-calm),0.0,1.0);
  // 4) Chromatic aberration (sample R/B at offset UVs, driven by pulse).
  float cIn=uCut.x*(1.0-calm),cOut=uCut.y*(1.0-calm);
  vec2 ca=(suv-.5)*((.002+.006*beat)*(1.0-calm)+.03*cIn);
  // A tiny, persistent RGB separation lets the prism read as dispersive glass
  // even in clean-composition mode; its pulse is deliberately sub-pixel at rest.
  ca+=(suv-.5)*(.0008+.0012*beat)*prismMode;
  vec3 scene=vec3(texture(uScene,suv+ca).r,texture(uScene,suv).g,texture(uScene,suv-ca).b);
  if(uC64>.5){
    // Two extra GPU texture taps approximate the VIC-II's composite-video
    // luma bandwidth. Logical pixel edges remain hard; only the electrical
    // signal has the slight horizontal softness of a PAL connection.
    vec2 compositeTap=vec2(1./320.,0.);
    vec3 left=texture(uScene,clamp(suv-compositeTap,0.,1.)).rgb;
    vec3 right=texture(uScene,clamp(suv+compositeTap,0.,1.)).rgb;
    vec3 centerPal=rgbToPal(scene),sidePal=rgbToPal((left+right)*.5);
    centerPal.x=mix(centerPal.x,sidePal.x,.18);   // luma retains most horizontal detail
    centerPal.yz=mix(centerPal.yz,sidePal.yz,.62); // PAL chroma bandwidth is much lower
    scene=max(palToRgb(centerPal),0.);
  }
  // EXIT: the picture rushes toward the viewer -- a radial zoom blur that grows over the last beat.
  if(cOut>.01){
    vec3 zb=vec3(0.);
    for(int i=1;i<=6;i++){ float k=1.-float(i)*.035*cOut; zb+=texture(uScene,.5+(suv-.5)*k).rgb; }
    scene=mix(scene,zb/6.,smoothstep(0.,.6,cOut));
  }

  // bloom: multi-scale pyramid built by bloom.cpp (the glow spreads across the screen, wire-width to full-frame)
  vec3 bloom=texture(uBloom,suv).rgb*.5;
  // Film halation sits inside the broader bloom. It is warm, saturation
  // preserving and self-limiting, so hot wire intersections acquire a glassy
  // core without turning the full frame orange.
  float bloomLuma=dot(bloom,vec3(.2126,.7152,.0722));
  vec3 halation=bloom*vec3(1.12,.30,.07)*smoothstep(.025,.38,bloomLuma)/(1.+bloomLuma);
  // A faint prismatic lens ghost mirrors only the wide bloom levels. Channel
  // separation makes it read as optical glass instead of duplicated geometry.
  vec2 lensAxis=suv-.5;
  vec2 lensUv=clamp(.5-lensAxis*(.64+.04*beat),vec2(.002),vec2(.998));
  vec3 lensBase=textureLod(uBloom,lensUv,3).rgb;
  vec3 lensGhost=mix(lensBase,lensBase.gbr,.22+.08*beat);
  float lensRing=exp(-abs(length(lensAxis)-(.26+.016*beat))*34.);


  // Eye candy: anamorphic horizontal streak + radial light rays (bright pixels only).
  vec3 streak=vec3(0),rays=vec3(0);
  for(int i=1;i<=8;i++){
    float fi=float(i);float wgt=exp(-fi*.33);
    float tap=mix(7.,3.,uGold);   // tighter taps for the golden glints, so they read as soft rays, not combs
    vec3 a=texture(uScene,suv+vec2(px.x*fi*tap,0)).rgb,b=texture(uScene,suv-vec2(px.x*fi*tap,0)).rgb;
    streak+=(max(a-.55,0.)+max(b-.55,0.))*wgt;
    vec2 dir=(vec2(.5)-suv)*(fi*.018);
    rays+=max(texture(uScene,suv+dir).rgb-.6,0.)*(1.-fi/9.);
    if(uGold>.5){   // vertical arm of the glint: with the horizontal streak, a four-point star
      vec3 u=texture(uScene,suv+vec2(0,px.y*fi*tap)).rgb,v=texture(uScene,suv-vec2(0,px.y*fi*tap)).rgb;
      streak+=(max(u-.45,0.)+max(v-.45,0.))*wgt*.8;
    }
  }
  streak*=mix(vec3(.55,.8,1.35),vec3(1.45,1.0,.42)*1.6,uGold)*.11;   // cool blue anamorphic tint, or gold glints
  rays*=mix(pal(uTime*.05),vec3(1.3,.9,.4),uGold)*.05*(.5+mlev+beat);   // rainbow rays, or gold in the golden scenes
  // Procedural background + art layer: art.frag renders it at half resolution into uArt, and the
  // renderer skips that pass while a logo card covers the screen (uArtOn = 0).
  vec3 bg=uArtOn>.5?texture(uArt,baseUv).rgb:vec3(.0015,.003,.013);

  // In logo mode the scene already contains the logo backdrop, so skip the
  // procedural background (it would wash out the picture) and use a lower
  // scene gain (the logo is 0-1, not a bright wireframe on black). hasLogo is
  // already computed above (before the warps).
  // Highlight knee on the wire layer: where hundreds of additive wires pile up (dense bundles, the
  // "bell" of a flower scene) the sum runs far past 1 and ACES flattens it to a white slab. Compress
  // the peak channel above a knee, preserving hue, so dense regions keep their colour and line
  // structure; isolated wires (below the knee) are untouched. Bloom is sampled separately, so the glow stays.
  { float sm=max(max(scene.r,scene.g),scene.b);
    const float knee=1.1;
    if(hasLogo<.5&&sm>knee){ float over=sm-knee; scene*=(knee+over/(1.+over*.9))/sm; } }
  { float fl=cIn*cIn*cIn;   // ENTRY: the new form lands with an exposure punch on the downbeat (wires + glow, not the background)
    scene*=1.+1.4*fl; bloom*=1.+1.6*fl; }
  vec3 hdr=(1.0-hasLogo)*bg*(1.0-.75*uGold) + scene*mix(1.35,1.0,hasLogo) + bloom*(.32+uMusicLevel*.70)*mix(1.0,.30,hasLogo);   // little glow over a logo card: it washes out
  // Photon orbit halo: a cool outer scattering rim and a warm inner caustic,
  // both formed in HDR before tone mapping so highlights retain their rolloff.
  { vec2 ringP=(uv-.5)*vec2(uResolution.x/max(uResolution.y,1.),1.);
    float ringR=length(ringP),orbit=.215+.004*sin(uTime*.72);
    float outer=exp(-deSquare((ringR-orbit-.018)/.012));
    float inner=exp(-deSquare((ringR-orbit+.010)/.008));
    float energy=(.035+.055*beat+.025*mlev)*photonMode*(1.0-.85*hasLogo);
    hdr+=vec3(.12,.48,1.25)*outer*energy+vec3(1.2,.30,.055)*inner*energy*.55; }
  hdr+=(halation*(.050+.035*uBeatDrive.y)+lensGhost*lensRing*(.010+.016*beat))
       *(1.0-.92*hasLogo)*(1.0-.55*uGold)*uFxAmount;
  hdr+=(streak+rays)*(1.0-.85*hasLogo);
  // GLOSS: a polished-glass finish. (1) a specular sweep glides across the picture every few seconds
  // and only catches what is already bright (wires, objects), like light rolling over chrome; (2) the
  // brightest highlights throw four-point diagonal glints, sampled from the blurred bloom so they
  // follow the glow; (3) a faint pulse of rim light on the screen edge, like a glass bezel.
  if(uGloss>.5){
    float glum=dot(hdr,vec3(.2126,.7152,.0722));
    float sph=fract(uTime/7.5);
    float spos=mix(-2.2,2.2,sph);
    float sd=dot(p,normalize(vec2(1.,.55)));
    float sweep=exp(-deSquare((sd-spos)*2.6))+.45*exp(-deSquare((sd-spos+.35)*7.));
    vec3 g=vec3(1.0,.93,.82)*sweep*smoothstep(.12,.9,glum)*(1.-smoothstep(1.2,2.6,glum))*(.45+.6*beat+.4*mlev);   // catches mid-bright detail, never pushes blown pixels further
    float gs=uResolution.y/900.;
    // Glints only where a neighbour is BRIGHTER than here: spikes run out of bright points into the dark,
    // while a uniformly bright (dense) region gets none. Soft-saturated so they can never blow out.
    vec3 c0=max(texture(uBloom,suv).rgb,vec3(.42));
    vec3 gl=vec3(0.);
    for(int i=1;i<=3;i++){
      vec2 d=px*float(i)*11.*gs;
      float wgt=1./float(i);
      gl+=wgt*(max(texture(uBloom,suv+vec2(d.x,d.y)).rgb-c0,0.)+max(texture(uBloom,suv+vec2(-d.x,d.y)).rgb-c0,0.)
              +max(texture(uBloom,suv+vec2(d.x,-d.y)).rgb-c0,0.)+max(texture(uBloom,suv+vec2(-d.x,-d.y)).rgb-c0,0.));
    }
    gl=gl/(1.+gl);
    g+=gl*vec3(.85,.95,1.25)*.6*(.6+beat)*(1.-smoothstep(1.,2.2,glum));
    vec2 ea=abs(uv-.5)*2.;
    float rim=pow(max(ea.x,ea.y),9.)*(.12+.12*sin(uTime*.9))*(.5+mlev);
    g+=pal(uTime*.05+uv.x*.3)*rim;
    hdr+=g*(1.0-.85*hasLogo)*uFxAmount;
  }
  if(uDepth>.5&&uFxAmount>.001) hdr+=depthMotes(p,uPointer*vec2(uResolution.x/max(uResolution.y,1.),1.),uPulse,uTime,mlev,beat)*(1.0-.8*hasLogo)*uFxAmount;
  hdr+=(1.0-hasLogo)*(1.0-uGold)*pal(length(p)*.08+uTime*.02)*pow(max(scene.r,max(scene.g,scene.b)),2.2)*(.45+uMusicLevel);

  // --- Uber-compositor signature FX ------------------------------------------
  // 5) SDF nested-triangle energy sculpture (screen space, pulsing).
  { vec2 sp=suv-.5; float aa=atan(sp.y,sp.x);
    float tri=cos(floor(.5+aa/2.0943951)*2.0943951-aa)*length(sp);
    float sdf=exp(-abs(tri-.20-.025*sin(uTime*2.))*120.0);
    hdr+=vec3(1.,.015,.002)*sdf*(.10+.4*beat)*clamp(uFxAmount,0.,1.)*(1.0-uGold); }
  // 6) Holographic spectral interference (subtle RGB sin stripes).
  { float holo=.5+.5*sin(uTime*.3);
    hdr+=clamp(uFxAmount,0.,1.)*(1.0-uGold)*holo*.04*vec3(sin(uv.x*90.+uTime*4.)*.5+.5,sin(uv.y*90.+uTime*4.+2.1)*.5+.5,sin((uv.x+uv.y)*90.+uTime*4.+4.2)*.5+.5); }
  // 7) Glitch slices (hash-driven horizontal displacement, beat-gated).
  // Gated off in logo mode: re-sampling uScene would re-inject the logo's
  // premultiplied RGB as an uncontrolled horizontal double-exposure.
  { float slice=step(.97,hash21(vec2(floor(uv.y*90.),floor(uTime*12.))));
    hdr+=slice*beat*(1.0-hasLogo)*texture(uScene,vec2(fract(uv.x+.025*sin(uTime*17.)),uv.y)).rgb*.4; }

  // 8) Scanlines / interlace (subtle, always on).
  hdr*=.985+.015*sin(gl_FragCoord.y*3.14159);

  // vignette (kept, slightly stronger)
  float vign=1.-smoothstep(.55,1.85,length(p*vec2(.82,1.)));
  hdr*=max(.30,vign);
  // Scene flow: the downbeat flash of a new scene, the exit's tightening iris, and cinema bars that
  // close over the exit and open with the entry.
  { // (the entry's exposure punch is applied to the wires and their glow only, before composition)
    hdr*=1.-.45*smoothstep(.25,1.6,length(p))*cOut;
    float bar=.105*max(cOut,cIn*.8)*(1.0-hasLogo);
    hdr*=smoothstep(bar,bar+.006,uv.y)*smoothstep(bar,bar+.006,1.-uv.y); }
  // Pixel-shader soft shadow: a darkened ellipse "cast" below the wireframe,
  // breathing with the scene scale and beat. Centered slightly low. Gated off
  // in logo mode — it would darken the center of the logo picture.
  float shScale=.62+.10*sin(uTime*.41)+.06*uMusicLevel;
  vec2 sc=(p-vec2(0.,-.55))/vec2(shScale,shScale*.5);
  float shadow=exp(-dot(sc,sc))* .38 * (1.0-hasLogo);
  hdr*= (1.0-shadow);
  // 9) Film grain (per-pixel, 60 fps time-quantized).
  hdr+=((hash(gl_FragCoord.xy+floor(uTime*60.))-.5)*.028);
  // 10) ACES tonemap + gentle contrast + gamma.
  // The logo card is already a finished 0..1 picture: expose it lower and skip the mid-tone lift
  // (pow < 1 brightens), or its silver letters burn out to white under the additive wires and bloom.
  hdr=aces(hdr*(1.+.45*uBeatDrive.y)*(.92+.38*mlev)*mix(1.0,.74,hasLogo));

  // --- Wild colour grading (black breaks only): hue drift, solarize on the downbeat, neon posterize ---
  { float k=(1.0-calm)*(uBgStyle>.5?.12:1.0);
    float ha=uTime*.12*k;float ch=cos(ha),sh=sin(ha);
    mat3 hue=mat3(.299+.701*ch+.168*sh,.299-.299*ch-.328*sh,.299-.3*ch+1.25*sh,
                  .587-.587*ch+.33*sh,.587+.413*ch+.035*sh,.587-.588*ch-1.05*sh,
                  .114-.114*ch-.497*sh,.114-.114*ch+.292*sh,.114+.886*ch-.203*sh);
    hdr=mix(hdr,hue*hdr,k);
    float sol=beat*(wid==3?0.:1.)*k*.18*(.4+mlev);
    // Only bright pixels solarize: abs(0-.5)*2 = 1 would lift the black background to grey on every beat.
    hdr=mix(hdr,abs(hdr-.5)*2.,sol*smoothstep(.15,.6,dot(hdr,vec3(.2126,.7152,.0722))));
    float pst=smoothstep(.55,.95,sin(uTime*.31))*k*.5;
    hdr=mix(hdr,floor(hdr*5.+.5)/5.,pst); }
  hdr=mix(hdr,hdr*vec3(1.10,1.0,.80),.55*uGold);   // warm grade for the golden scenes
  hdr=(hdr-.5)*1.075+.5;
  hdr=pow(max(hdr,0.),vec3(mix(.86,1.0,hasLogo)));
  if(uC64>.5){
    ivec2 logical=ivec2(floor(baseUv*vec2(320.,200.)));
    // Let the HDR bloom pyramid contribute before VIC-II palette mapping. The
    // resulting phosphor halo is still quantized to real palette entries.
    vec3 phosphor=texture(uBloom,suv).rgb;
    hdr=nearestC64(clamp(hdr*1.78+phosphor*.48+bayer4(logical)*.10,0.,1.));
    // Power-on defaults: blue screen (colour 6) inside a light-blue border
    // (colour 14). Up to this point every pixel is a literal VIC-II colour.
    if(dot(hdr,hdr)<1e-6)hdr=c64Color(6);
    float activeScreen=step(32.,c64Raster.x)*step(c64Raster.x,352.)*
                       step(36.,c64Raster.y)*step(c64Raster.y,236.);
    float activePixel=step(0.,c64ActiveUv.x)*step(c64ActiveUv.x,1.)*
                      step(0.,c64ActiveUv.y)*step(c64ActiveUv.y,1.);
    hdr=mix(c64Color(14),hdr,activeScreen);

    // GPU raster bars live in the border just as they did in C64 demos: the
    // colour register is changed as the beam advances down the display. Music
    // and the shared beat envelope control brightness, not geometry or CPU work.
    int barPalette[8]=int[8](2,8,10,7,13,3,14,4);
    float barPhase=fract(c64Raster.y/72.-uTime*(.18+.08*mlev));
    float rasterBar=pow(max(0.,1.-abs(barPhase-.5)*4.),2.)*(.20+.45*beat+.18*mlev);
    int barIndex=(int(floor(c64Raster.y/6.))+int(floor(uTime*10.)))&7;
    hdr=mix(hdr,c64Color(barPalette[barIndex]),(1.-activeScreen)*rasterBar);

    // Original VIC-II layer: six scanline-synchronized register bands shift
    // independently in character-clock steps, creating a raster-interrupt
    // parallax field behind the model. A tiny deterministic beat shimmer recalls
    // per-cell colour-RAM animation without changing the underlying mesh.
    float rowBand=floor(logical.y/32.);
    float shimmer=step(.91,fract(sin(dot(floor(vec2(logical)/8.),vec2(12.9898,78.233)))*43758.5453));
    int cellInk=shimmer>.5?7:3;
    float cellGate=activeScreen*activePixel*shimmer*(.15+.20*beat);
    hdr=mix(hdr,c64Color(cellInk),cellGate);

    // VIC-II multicolour sprite data: a deterministic 24x21 pixel spacecraft
    // silhouette with transparent corners, two shared colours and one unique
    // colour. Doubled X pixels reproduce hardware multicolour mode. Raster
    // multiplexing reuses the same sprite data at four Y positions per frame.
    float spriteX=fract(uTime*.055)*368.-24.;
    float spriteDx=mod(c64Raster.x-spriteX+384.,384.);
    float spriteCol=floor(spriteDx*.5);
    float spriteRow=floor(mod(c64Raster.y+floor(uTime*50.)*.18,48.)*.5);
    float inSprite=step(0.,spriteCol)*step(spriteCol,23.)*step(0.,spriteRow)*step(spriteRow,20.);
    float rowWidth=0.;
    if(spriteRow<2.)rowWidth=2.;
    else if(spriteRow<4.)rowWidth=6.;
    else if(spriteRow<7.)rowWidth=10.;
    else if(spriteRow<14.)rowWidth=11.;
    else if(spriteRow<17.)rowWidth=9.;
    else if(spriteRow<19.)rowWidth=6.;
    else rowWidth=2.;
    float spriteCenter=11.5;
    float silhouette=step(abs(spriteCol-spriteCenter),rowWidth);
    float wingNotch=step(7.,spriteRow)*step(spriteRow,14.)*
                    (step(spriteCol,2.)+step(21.,spriteCol));
    float engineCut=step(18.,spriteRow)*step(spriteCol,9.)*step(14.,spriteCol);
    float spriteVisible=inSprite*silhouette*(1.-min(wingNotch+engineCut,1.))*activeScreen;
    float cockpit=step(abs(spriteCol-spriteCenter),2.)*step(4.,spriteRow)*step(spriteRow,10.);
    float stripe=step(15.,spriteRow)*step(spriteRow,17.)*step(abs(spriteCol-spriteCenter),5.);
    int spriteColor=cockpit>.5?3:(stripe>.5?7:10);
    hdr=mix(hdr,c64Color(spriteColor),spriteVisible*(.70+.30*beat));

    // PAL CRT presentation. The beam is brightest through the centre of each
    // raster line and falls off at its edges; alternating line phase produces
    // the tiny red/blue chroma displacement characteristic of PAL decoding.
    // This happens after VIC-II palette lookup, as it would on a real display.
    float beamPhase=fract(c64Raster.y);
    float beamShape=exp(-pow((beamPhase-.5)/(.29+.025*beat),2.));
    // Keep the PAL beam texture visible without crushing the 3D wire signal.
    // At 1080p each logical raster line spans several display rows, so a dark
    // trough below .75 reads as missing geometry instead of phosphor shading.
    float scanline=.78+.22*beamShape;
    int rasterLine=int(floor(c64Raster.y));
    float palPhase=(rasterLine&1)==0?1.:-1.;
    vec3 displayPal=rgbToPal(hdr);
    float phaseError=palPhase*(.014+.008*mlev);
    float cp=cos(phaseError),sp=sin(phaseError);
    displayPal.yz=mat2(cp,-sp,sp,cp)*displayPal.yz;
    float dotCrawl=sin((c64Raster.x*.5+c64Raster.y+floor(uTime*50.))*3.14159265);
    displayPal.x+=dotCrawl*.010*(.35+.65*mlev);
    hdr=clamp(palToRgb(displayPal),0.,1.25)*scanline;
    // Very mild horizontal phosphor persistence softens only the beam, never
    // the underlying logical pixels or their hard 320-column boundaries.
    hdr=mix(hdr,(hdr+vec3(hdr.g,hdr.b,hdr.r))*.5,.018);
    float hot=smoothstep(.58,.96,max(hdr.r,max(hdr.g,hdr.b)));
    hdr+=c64Color(3)*hot*(.018+.038*beat); // phosphor flare on bright raster hits
    float maskCell=mod(floor(gl_FragCoord.x),3.);
    vec3 shadowMask=maskCell<1.?vec3(1.,.93,.90):maskCell<2.?vec3(.92,1.,.92):vec3(.90,.94,1.);
    hdr*=mix(vec3(1.),shadowMask,.16);
    float tubeVignette=1.-.18*pow(clamp(max(abs(tubeP.x),abs(tubeP.y)),0.,1.),4.);
    hdr*=tubeVignette*tubeMask;
  }
  // Final touch: triangular-PDF dither (+-1 LSB) so the slow dark gradients of the background styles
  // (nebula gas, synthwave sky) quantise to 8 bits without visible banding.
  vec2 dq=gl_FragCoord.xy+fract(uTime*7.31)*64.;
  if(uC64<.5)hdr+=(hash(dq)+hash(dq+37.7)-1.0)/255.0;
  FragColor=vec4(hdr,1);
}
