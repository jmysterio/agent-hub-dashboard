/**
 * The column, drawn in one pass from five photographs: storm cloud, storm deck, garden, sea surface and sea bed.
 * Coordinates are "tower units": 440 wide, 848 high, y down. `column.ts` draws the wireframe on top in the same units.
 */
export const COLUMN_VERTEX_SHADER = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;

export const COLUMN_FRAGMENT_SHADER = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 R; uniform float t,storm,rain,fog,swell,glow,flash,bloom,power; uniform vec2 fp;
uniform sampler2D cloud,deck,garden,sea,bed;
float h1(float n){return fract(sin(n)*43758.5453);} float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.;a*=.5;}return s;}
float box(vec2 u){vec2 s=step(vec2(0),u)*step(u,vec2(1));return s.x*s.y;}
float wave(vec2 u){float A=1.4+swell*9.+storm*2.6;return (sin(u.x*9.+t*1.5)+.6*sin(u.y*13.-t*1.9)+.4*sin((u.x+u.y)*21.+t*2.7))*A*.5;}
void main(){
  vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/R*vec2(440.,848.); vec3 c=vec3(0);
  float k=1.-abs(p.x-220.)/220.; // 0 at the side edges, 1 at the front edge
  // ---- cloud
  vec2 w=vec2(fbm(p*.018+t*.04),fbm(p*.018+31.-t*.03))-.5;
  vec2 u=(p-vec2(-2.+sin(t*.05)*8.,46.))/vec2(446.,236.)+w*.04;
  float wall=smoothstep(1.,30.,p.x+w.x*26.)*smoothstep(439.,410.,p.x+w.y*26.); float L=texture(cloud,u).r*box(u)*wall;
  vec2 u2=vec2((p.x+60.+t*2.2)/560.,(p.y-92.)/186.)+w*.05; float D2=texture(deck,u2).r*step(0.,u2.y)*step(u2.y,1.);
  D2*=smoothstep(272.,214.,p.y+w.x*100.)*smoothstep(8.,62.,p.x+w.y*40.)*smoothstep(432.,378.,p.x+w.x*40.);
  L=max(L,D2*smoothstep(.12,.75,storm)*.92);
  vec3 lit=mix(mix(vec3(.17,.14,.36),vec3(.70,.65,.97),smoothstep(.04,.55,L)),vec3(1.,.985,.96),smoothstep(.5,.98,L));
  vec3 dk=mix(mix(vec3(.07,.06,.18),vec3(.40,.36,.66),smoothstep(.08,.70,L)),vec3(.90,.84,.98),smoothstep(.66,1.,L));
  vec3 cc=mix(lit,dk,storm*.85); cc+=vec3(1.,.36,.08)*storm*.42*smoothstep(180.,270.,p.y)*L;
  cc+=vec3(.75,.82,1.)*flash*1.7*exp(-length((p-fp)*vec2(1.,1.5))/80.)*(.3+L);
  c=cc*smoothstep(.02,.34,L);
  // ---- fog bank (backlog)
  float f=fbm(vec2(p.x*.011-t*.07,p.y*.03+t*.02)); f=smoothstep(.34,.8,f)*smoothstep(280.,325.,p.y)*smoothstep(400.,345.,p.y)*smoothstep(0.,50.,p.x)*smoothstep(440.,390.,p.x);
  // ---- garden (ready to build)
  vec2 g=(p-vec2(0.,232.))/vec2(440.,250.); g.x+=sin(t*1.2+g.y*8.+p.x*.04)*.0045*(1.-g.y)*(1.+storm*2.2);
  vec3 G=texture(garden,g).rgb*box(g); G=pow(G,vec3(.86)); G*=mix(1.06,.80,storm)+bloom*.55; G=mix(G,1.-exp(-G*1.5),.5); G+=G*vec3(.7,.8,1.)*flash*.8;
  float gl=max(G.r,max(G.g,G.b)); c=mix(c,vec3(0),smoothstep(.03,.16,gl)*step(300.,p.y))+G*(p.y<300.?1.-smoothstep(.1,.5,L):1.);
  c=mix(c,vec3(.62,.62,.82),f*(.10+fog*.75));
  // ---- rain
  float rr=0.; for(int i=0;i<3;i++){float fi=float(i);float x=p.x+p.y*.14+fi*40.;float cl=floor(x/(2.6+fi));float h=h1(cl*1.7+fi*9.);
    float y=fract(p.y*(.0052+.002*h)-t*(1.5+h)+h*7.);rr+=smoothstep(.0,.03,y)*smoothstep(.16,.03,y)*step(.62,h1(cl+fi*3.))*(.55-.13*fi);}
  c+=vec3(.62,.78,1.)*rr*rain*smoothstep(225.,300.,p.y)*smoothstep(476.,440.,p.y)*smoothstep(4.,26.,p.x)*smoothstep(436.,414.,p.x)*.8;
  // ---- water body and sea bed (done)
  float bot=770.+70.*k; float inW=smoothstep(588.,606.,p.y+w.y*8.)*step(p.y,bot)*step(1.,p.x)*step(p.x,439.);
  vec2 b=(p-vec2(-6.,506.))/vec2(452.,346.); b+=vec2(sin(p.y*.09+t*1.1),cos(p.x*.07+t*.9))*.0022*(1.+storm);
  vec3 B=texture(bed,b).rgb; float bl=dot(B,vec3(.25,.55,.2)); float deep=smoothstep(600.,800.,p.y);
  vec3 W=mix(vec3(.01,.035,.17),vec3(.16,.34,.86),smoothstep(.03,.42,bl)); W=mix(W,vec3(.80,.87,1.),smoothstep(.30,.62,bl)*(.35+.65*deep)); W=mix(W,B*vec3(1.1,1.,.85),.24);
  float q=abs(fbm(p*vec2(.035,.06)+vec2(t*.22,-t*.13))-fbm(p*vec2(.04,.055)-vec2(t*.17,t*.1))); float ca=smoothstep(.055,.0,q)*deep;
  W+=vec3(.6,.85,1.)*ca*(.32*(1.-storm*.7)+glow*.9); W*=mix(1.22,.98,storm); W+=W*glow*vec3(.35,.9,.8); W=mix(W,vec3(.05,.06,.17),storm*.3*(1.-deep));
  float sp=step(.986,h2(floor(p*1.5)+floor(t*2.)))*deep*smoothstep(.4,.7,bl); W+=sp*.5;
  c=mix(c,W,inW);
  float e=bot-p.y; c+=inW*smoothstep(5.,0.,e)*mix(vec3(1.,.35,.45),vec3(1.,.9,.95),h2(floor(p*.7)))*.55;
  // ---- the slab of sea surface (review ready)
  vec2 s; float dy=0.; for(int i=0;i<3;i++){float X=(p.x-220.)/214.,Q=(p.y+dy-602.)/60.; s=vec2(X+Q+1.,Q-X+1.)*.5; dy=wave(s);}
  float n=(fbm(s*9.+t*.05)-.5)*.17; float ed=min(min(s.x,1.-s.x),min(s.y,1.-s.y))+n; float on=smoothstep(.015,.04,ed);
  vec3 S=texture(sea,vec2(s.x*.9+t*.006,s.y*.62+.30+sin(t*.12)*.03)+vec2(wave(s.yx),wave(s))*.0016).rgb; float sl=dot(S,vec3(.3,.4,.3));
  vec3 SS=mix(vec3(.10,.18,.50),vec3(.34,.50,.96),smoothstep(.03,.34,sl)); SS=mix(SS,vec3(.95,.97,1.),smoothstep(.30,.72,sl)); SS+=wave(s)*.022;
  SS=mix(SS,vec3(.95,.97,1.),smoothstep(.11,.03,ed)*(.45+.55*vn(p*.35+t))*.95); SS*=mix(1.15,.95,storm); SS+=vec3(.5,.6,1.)*flash*.25;
  float side=0.; for(int i=1;i<7;i++){float fi=float(i)*2.6;float X=(p.x-220.)/214.,Q=(p.y-fi-602.)/60.;vec2 z=vec2(X+Q+1.,Q-X+1.)*.5;float nn=(fbm(z*9.+t*.05)-.5)*.17;side=max(side,smoothstep(.015,.03,min(min(z.x,1.-z.x),min(z.y,1.-z.y))+nn)*(1.-float(i)/8.));}
  c=mix(c,mix(vec3(.32,.46,.86),vec3(.96,.98,1.),vn(p*vec2(.5,.16)))*mix(1.,.7,storm),side*(1.-on)*.9); c=mix(c,SS,on);
  // ---- slide film
  c+=(h2(p*2.1+fract(t)*91.)-.5)*.055*smoothstep(.0,.06,max(c.r,max(c.g,c.b))); 
  c*=smoothstep(0.,1.,power*1.6-abs(p.y/848.-.5)*1.2);
  o=vec4(pow(max(c,0.),vec3(.95)),1.);
}`;
