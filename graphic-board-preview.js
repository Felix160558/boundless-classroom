const protonTransfer = {
  en:{
    reply:'A conjugate acid–base pair differs by exactly one proton, H⁺. Look at the gold hydrogen on the board. NH₄⁺ transfers a proton to OH⁻. That leaves NH₃ and forms H₂O. The two conjugate pairs are NH₄⁺ / NH₃ and H₂O / OH⁻.',
    board:{
      title:'Conjugate acid–base pairs',
      points:['A pair differs by one H⁺.', 'NH₄⁺ donates. OH⁻ accepts.', 'NH₄⁺ + OH⁻ → NH₃ + H₂O'],
      visual:{kind:'proton-transfer',language:'en',alt:'NH₄⁺ transfers its highlighted proton to OH⁻. NH₄⁺ becomes NH₃ and OH⁻ becomes H₂O.'},
    },
  },
  zh:{
    reply:'共轭酸碱对只差一个质子 H⁺。看白板上标成金色的氢。NH₄⁺ 把一个质子转给 OH⁻，自己变成 NH₃，OH⁻ 则变成 H₂O。两组共轭酸碱对是 NH₄⁺ / NH₃ 和 H₂O / OH⁻。',
    board:{
      title:'共轭酸碱对',
      points:['一对只相差一个 H⁺。', 'NH₄⁺ 给出质子，OH⁻ 接受质子。', 'NH₄⁺ + OH⁻ → NH₃ + H₂O'],
      visual:{kind:'proton-transfer',language:'zh',alt:'金色的质子从 NH₄⁺ 转移给 OH⁻，使它们分别变成 NH₃ 和 H₂O。'},
    },
  },
};

const refraction = {
  reply:'喵，光斜着从空气进入水时，传播速度会改变，方向也会随之改变。看图里的虚线，它垂直于水面，叫作法线。光进入水后更靠近法线。你可以再问我抛物线为什么越来越陡，比较另一种图文讲解。',
  board:{title:'光为什么在水面转弯？',points:['速度改变，传播方向随之改变','从空气进入水，折射光靠近法线'],visual:{alt:'入射光斜着到达水面，折射光在水下相对竖直法线的夹角更小。',marks:[
    ['box',22,155,596,144,'blue'],
    ['line',22,155,618,155,'ink'],
    ['line',320,32,320,63,'ink'],['line',320,76,320,107,'ink'],['line',320,120,320,146,'ink'],
    ['line',320,170,320,197,'ink'],['line',320,210,320,239,'ink'],['line',320,252,320,286,'ink'],
    ['arrow',138,56,320,155,'gold'],['arrow',320,155,420,274,'teal'],['dot',320,155,5,'ink'],
    ['label',96,119,'空气','ink'],['label',83,228,'水','blue'],['label',366,50,'法线','ink'],
    ['label',190,35,'入射光','gold'],['label',488,262,'折射光','teal'],
  ]}},
};

const parabola = {
  reply:'喵，看 y = x² 在 x ≥ 0 的那一段。向右走同样远，越靠右，曲线向上抬升得越多。图上两段金线一样长，右边的绿色竖线却更长。',
  board:{title:'抛物线为什么越往右越陡？',points:['两段水平距离相等','右边一段的高度变化更大'],visual:{alt:'画出 y 等于 x 的平方的正半轴部分。两段相同长度的水平变化，对应左小右大的竖直变化。',marks:[
    ['arrow',82,264,594,264,'ink'],['arrow',82,264,82,28,'ink'],
    ['path',[[82,264],[122,262],[162,256],[202,246],[242,232],[282,214],[322,192],[362,166],[402,136],[442,102],[482,64],[516,28]],'blue'],
    ['arrow',162,256,242,256,'gold'],['arrow',242,256,242,232,'teal'],
    ['arrow',402,136,482,136,'gold'],['arrow',482,136,482,64,'teal'],
    ['dot',162,256,4,'blue'],['dot',242,232,4,'blue'],['dot',402,136,4,'blue'],['dot',482,64,4,'blue'],
    ['label',570,290,'x','ink'],['label',50,43,'y','ink'],['label',373,54,'y = x²','blue'],
  ]}},
};

export function graphicBoardExample(question='') {
  if (!question) return protonTransfer.en;
  if (/共轭|质子转移|conjugate|proton\s+transfer/i.test(question)) {
    return /[\u3400-\u9fff]/.test(question) ? protonTransfer.zh : protonTransfer.en;
  }
  if (/折射|光.+(进水|入水)|refract/i.test(question)) return refraction;
  if (/抛物线|二次函数|parabola|x\s*²|x\^2/i.test(question)) return parabola;
  return null;
}
