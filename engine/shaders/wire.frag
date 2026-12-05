#version 410 core
in float gDepth;
in vec3 gObject;
in vec2 gNdc;
in float gSide;
in float gAlong;
flat in float gEdge;
// shader bodies below use the old names
#define vDepth gDepth
#define vObject gObject
#define vNdc gNdc
uniform float uWidthPx;

out vec4 FragColor;
uniform float uTime;
uniform vec3 uColor;
uniform float uMusicLevel;
uniform vec4 uBeatDrive; // pulse, flash, bass, beat phase
uniform vec3 uMusicBands; // analysed bass, mid and treble energy
uniform float uGain;   // density compensation for additive blending (C++: wireGainFor)
uniform int uStyle;    // 0 electric, 1 gold, 2 PulseGrid, 3 C64, 4 aurora, 5 prism, 6 photon lens

vec3 palette(float t){
  return .50+.50*cos(6.2831853*(vec3(.03,.31,.62)+t));
}
const vec3 C64_PALETTE[16]=vec3[16](
  vec3(0),vec3(1),vec3(129,51,56)/255.,vec3(117,206,200)/255.,
  vec3(142,60,151)/255.,vec3(86,172,77)/255.,vec3(46,44,155)/255.,vec3(237,241,113)/255.,
  vec3(142,80,41)/255.,vec3(85,56,0)/255.,vec3(196,108,113)/255.,vec3(74)/255.,
  vec3(123)/255.,vec3(169,255,159)/255.,vec3(112,109,235)/255.,vec3(178)/255.);
vec3 c64Palette(int i){return C64_PALETTE[clamp(i,0,15)];}

float lightSheet(vec3 p,vec3 n,float phase,float width){
  float d=dot(p,normalize(n))+sin(phase)*.46;
  return exp(-abs(d)*width);
}

// Signal packets: every wire carries a bright pulse that runs along it at its own speed and phase, so the
// whole mesh reads as circuitry with data flowing through it. Returns an extra gain (>=0) for this fragment.
float packet(float along,float id,float t,float music){
  float h1=fract(sin(id*12.9898)*43758.5453),h2=fract(sin(id*78.233+1.7)*12345.678);
  float speed=.18+.5*h1+.25*music;
  float head=fract(t*speed+h2);
  float d=abs(along-head);d=min(d,1.-d);                       // wrap: the packet re-enters at the other end
  float on=step(.35,h1);                                        // only some wires carry a packet at a time
  return on*exp(-d*d*260.)*(1.6+1.6*music);
}
void main(){
  // soft-edged line profile: full intensity in the core, falling to 0 over the antialiasing skirt
  float hw=.5*uWidthPx+.75;
  float edge=1.-smoothstep((hw-.75)/hw,1.,abs(gSide));
  edge*=1./max(1.,.55*uWidthPx);   // keep total energy near that of a 1 px line as wires get wider
  float music=clamp(uMusicLevel,0.,1.);
  vec3 p=vObject;
  if(uStyle==1){
    // Golden glimmer. Brightness comes from additive overlap (dense orbit regions glow, as in the
    // uber256-lab originals); on top, each little dash twinkles on its own phase and a shimmer band
    // sweeps across the cloud.
    vec3 h=fract(sin(vec3(dot(floor(p*90.),vec3(12.9898,78.233,37.719)))+vec3(0.,1.7,3.1))*vec3(43758.5453,22578.1459,19642.349));
    float twinkle=pow(.5+.5*sin(uTime*(2.6+4.0*h.y)+h.x*6.2831853),30.);
    float sheen=exp(-abs(dot(p,normalize(vec3(.8,.45,.3)))-2.4*sin(uTime*.45))*2.6);
    vec3 gold=mix(vec3(1.0,.50,.10),vec3(1.0,.80,.36),h.z);
    vec3 col=gold*(.80+.75*sheen+.40*music)*(.55+.45*vDepth)+vec3(1.0,.94,.72)*twinkle*5.0;
    FragColor=vec4(col*uGain*2.4*edge,1.0);
    return;
  }
  if(uStyle==2){
    // PulseGrid keeps the supplied effect's cool C64-derived pastels while
    // using continuous phase blends rather than abrupt palette indices.
    vec3 blue=vec3(.34,.42,1.00),cyan=vec3(.23,1.00,1.00);
    vec3 green=vec3(.47,1.00,.52),pink=vec3(1.00,.18,.76);
    float phase=.5+.5*sin(dot(p,vec3(.73,1.11,.47))*2.4+uTime*.62);
    float accent=.5+.5*sin(dot(p,vec3(-.31,.58,1.0))*4.7-uTime*.91);
    vec3 color=mix(blue,cyan,phase);
    color=mix(color,mix(green,pink,accent),.26+.18*music);
    float floorMask=1.-smoothstep(-1.42,-1.24,p.y);
    vec3 floorColor=mix(vec3(.025,.08,.15),cyan,.22+.25*phase);
    color=mix(color,floorColor,floorMask);
    float wave=pow(.5+.5*sin(length(p.xz)*8.5-uTime*4.1),10.);
    float seam=pow(.5+.5*sin(dot(p,vec3(1.7,-1.1,.9))*7.0-uTime*2.2),14.);
    float pk=packet(clamp(gAlong,0.,1.),gEdge,uTime,music);
    color*=.98+.58*music+.42*phase;
    color+=green*wave*(.16+.30*music)*(1.-floorMask*.25);
    color+=mix(cyan,pink,accent)*seam*(.12+.34*music)*(1.-floorMask*.65);
    color+=mix(vec3(.90,.96,1.),pink,accent)*pk*.82*vDepth;
    FragColor=vec4(color*uGain*2.65*edge*(.68+.32*vDepth),1.0);
    return;
  }
  if(uStyle==3){
    // Discrete colour-RAM cells and stepped cycling: no interpolated modern
    // rainbow. Values come from the canonical 16-colour C64 palette above.
    ivec3 cell=ivec3(floor((p+vec3(3.))*4.));
    int phase=int(floor(uTime*8.))+cell.x+cell.y*3+cell.z*5;
    int bright[8]=int[8](3,13,7,10,14,1,13,3);
    vec3 color=c64Palette(bright[(phase%8+8)%8]);
    float raster=step(.055,fract(gAlong*40.+float(cell.x+cell.y)));
    float pk=packet(clamp(gAlong,0.,1.),gEdge,floor(uTime*50.)/50.,music);
    color=mix(color,c64Palette(1),pk*.72);
    FragColor=vec4(color*uGain*4.80*edge*(.72+.28*vDepth)*raster,1.0);
    return;
  }
  if(uStyle==4){
    // Aurora glass: cool spectral bands, warm calibration ticks and sharp
    // travelling glints evaluated per fragment on the GPU.
    float beat=clamp(uBeatDrive.x,0.,1.),flash=clamp(uBeatDrive.y,0.,1.);
    vec3 bands=clamp(uMusicBands,vec3(0.),vec3(1.));
    float bass=max(bands.x,clamp(uBeatDrive.z,0.,1.));
    float field=dot(p,normalize(vec3(.74,.42,.53)))*2.1+length(p.xz)*1.7-uTime*(.34+.12*bands.y);
    float band=.5+.5*cos(field*2.4);
    vec3 deep=vec3(.055,.19,.62),cyan=vec3(.14,.92,1.0),violet=vec3(.62,.22,1.0);
    vec3 color=mix(mix(deep,cyan,smoothstep(.18,.82,band)),violet,smoothstep(.70,.98,band)*.62);
    float calibration=pow(max(0.,cos(field*(7.0+bands.z*1.4)-uTime*.8)),18.);
    float pulse=.66+.17*sin(uTime*1.8+length(p)*3.)+.48*beat;
    float pk=packet(clamp(gAlong,0.,1.),gEdge,uTime,music);
    color=mix(color,vec3(1.,.63,.24),calibration*(.48+.24*bands.z+.42*flash));
    color+=vec3(.72,.92,1.)*pk*(.55+.6*bass+.35*beat)*vDepth;
    color+=vec3(.30,.52,1.)*bands.y*.12;
    color*=1.+.28*bass;
    FragColor=vec4(color*uGain*3.1*edge*pulse*(.72+.28*vDepth),1.0);
    return;
  }
  if(uStyle==5){
    // Spectral prism: angular interference bands wrap the armillary into a
    // dichroic glass surface. Treble sharpens the caustic ridges; beat attacks
    // energize the moving packets without changing the model topology.
    float beat=clamp(uBeatDrive.x,0.,1.),flash=clamp(uBeatDrive.y,0.,1.);
    vec3 bands=clamp(uMusicBands,vec3(0.),vec3(1.));
    float theta=atan(p.z,p.x),radial=length(p.xz);
    float phase=theta*5.0+p.y*(5.2+bands.y*2.0)+radial*3.1-uTime*(.42+.3*bands.z);
    vec3 color=.46+.48*cos(phase+vec3(0.,2.15,4.25));
    float caustic=pow(max(0.,cos(phase*3.0-theta*2.0)),mix(20.,34.,bands.z));
    float packetLight=packet(clamp(gAlong,0.,1.),gEdge,uTime,music);
    color=mix(color,vec3(.18,.95,1.),caustic*(.35+.32*flash));
    color+=vec3(1.,.32,.82)*packetLight*(.3+.8*beat+.6*bands.x)*vDepth;
    color*=.72+.35*beat+.24*bands.y;
    FragColor=vec4(color*uGain*3.0*edge*(.7+.3*vDepth),1.0);
    return;
  }
  if(uStyle==6){
    // Photon lens: relativistic-looking accretion filaments and a hot photon
    // ring are evaluated around each 3D wire fragment. Bass expands the ring,
    // while flash and treble power the polar jets and fine photon packets.
    float beat=clamp(uBeatDrive.x,0.,1.),flash=clamp(uBeatDrive.y,0.,1.);
    vec3 bands=clamp(uMusicBands,vec3(0.),vec3(1.));
    float r=max(length(p.xz),.045),theta=atan(p.z,p.x);
    float photonR=.48+.025*sin(theta*5.-uTime*.7)+.035*bands.x+.025*beat;
    float ring=exp(-pow((r-photonR)*25.,2.));
    float disk=exp(-abs(p.y-.08*sin(theta*3.+uTime*.34))*34.)*exp(-abs(r-.82)*5.);
    float lensPhase=theta*9.+1.7/r-uTime*(1.3+.4*bands.z);
    float lensFilament=pow(.5+.5*cos(lensPhase),14.)*disk;
    float jet=exp(-r*5.)*pow(max(0.,abs(p.y)-.45),2.)*4.;
    float packetLight=packet(clamp(gAlong,0.,1.),gEdge,uTime,music);
    vec3 color=mix(vec3(.045,.16,.66),vec3(1.,.30,.045),clamp(disk*1.8+ring*.8,0.,1.));
    color+=vec3(1.,.84,.42)*ring*(.55+beat+flash*.8);
    color+=vec3(.2,.72,1.)*lensFilament*(.35+.7*bands.y);
    color+=vec3(.55,.79,1.)*jet*(.2+.65*flash);
    color+=vec3(1.,.62,.28)*packetLight*(.35+.75*beat+.55*bands.x)*vDepth;
    FragColor=vec4(color*uGain*3.25*edge*(.72+.28*vDepth),1.0);
    return;
  }

  float wirePhase=dot(p,vec3(.19,.37,.53))*1.75+length(p.xy)*.23+uTime*.135;
  vec3 wireCycle=palette(wirePhase+music*.12);

  float matrixA=pow(.5+.5*sin(p.x*7.0+p.y*11.0+p.z*13.0+uTime*(2.0+music*1.7)),5.0);
  float matrixB=pow(.5+.5*sin(p.x*17.0-p.y*5.0+p.z*9.0-uTime*(1.35+music)),7.0);
  float matrixC=pow(.5+.5*sin((p.x+p.y-p.z)*21.0+uTime*3.1),12.0);

  float sheet=0.0;
  sheet+=lightSheet(p,vec3(.8,.25,.52),uTime*.82+p.z*.7,7.0);
  sheet+=lightSheet(p,vec3(-.35,.9,.18),uTime*1.15+p.x*.6,9.0);
  sheet+=lightSheet(p,vec3(.18,-.44,1.0),uTime*.67+p.y*.8,6.0);

  float rim=pow(clamp(1.0-abs(vNdc.x)*.36-abs(vNdc.y)*.25,0.,1.),.55);
  float pulse=.82+.16*sin(uTime*1.7+dot(p,vec3(.7,.2,.4)))+music*.55;
  float lattice=matrixA*.95+matrixB*.65+matrixC*.55+sheet*.78;

  vec3 hot=palette(wirePhase*.62+uTime*.05+matrixA*.18);
  vec3 electric=wireCycle*(1.15+lattice*1.35)+hot*(matrixC*.85+sheet*.92);
  vec3 base=uColor*(.22+.16*music);
  vec3 color=(base+electric)*pulse*vDepth*(.62+rim*.55);
  color+=vec3(.12,.34,1.0)*matrixB*music*.75;

  float pk=packet(clamp(gAlong,0.,1.),gEdge,uTime,music);
  color+=palette(wirePhase*.5+uTime*.08+gEdge*.013)*pk*1.1*vDepth;
  FragColor=vec4(color*uGain*edge,1.0);
}
