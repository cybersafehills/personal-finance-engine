import os
from PIL import Image,ImageDraw,ImageFont
R='docs/ios-build5-certification/store-pictures/';W,H=1206,2622
G=((47,90,43),(31,59,27));O=((201,104,18),(186,92,8));L=((198,221,78),(182,208,56))
INK=(25,48,22)
def F(s):
    f=ImageFont.truetype('/System/Library/Fonts/SFNSRounded.ttf',s)
    ax=f.get_variation_axes(); f.set_variation_by_axes([a['maximum'] if b'eight' in a.get('name',b'') else a['default'] for a in ax]); return f
SET=[('02-home','m-home',G,'Your money,\nat a glance',0),('03-pay-who','m-pay-who',O,'Choose who\nto pay',0),('04-pay-amount','m-pay-amount',L,'Type the amount,\nconfirm in MoMo',0),
('05-activity','m-activity',G,'Every payment\nin one list',0),('06-insights','m-insights',O,'Understand\nwhere it goes',0),('07-budget','05-budget',L,'Budgets that\nshow what is left',1),
('08-goals','m-goals',G,'Save toward\nwhat matters',1),('09-import','m-csv',O,'Bring in your\npast records',0),('10-business','07-business',L,'Keep business\nmoney apart',0)]
def lines(d,t,f,y,col,tr=-3,lh=128):
    for l in t.split('\n'):
        w=sum(d.textlength(c,font=f)+tr for c in l)-tr; x=(W-w)/2
        for c in l: d.text((x,y),c,font=f,fill=col); x+=d.textlength(c,font=f)+tr
        y+=lh
    return y
os.makedirs(R+'en-minimal',exist_ok=True)
for name,raw,bg,cap,paid in SET:
    im=Image.new('RGB',(W,H));d=ImageDraw.Draw(im)
    for y in range(H):
        t=y/H; d.line((0,y,W,y),fill=tuple(round(a+(b-a)*t) for a,b in zip(*bg)))
    col=INK if bg is L else (255,255,255)
    y=lines(d,cap,F(116),120,col)
    if paid:
        f=F(46);w=d.textlength('Paid plan',font=f);y+=34
        d.rounded_rectangle(((W-w)/2-34,y,(W+w)/2+34,y+76),38,fill=INK if bg is L else (198,221,78)); d.text((W/2,y+38),'Paid plan',font=f,fill='white' if bg is L else INK,anchor='mm')
    top=530; w=990; b=26
    s=Image.open(R+f'raw/{raw}.png').convert('RGB'); h=round(w*s.height/s.width); s=s.resize((w,h),Image.LANCZOS)
    x=(W-w)//2
    lay=Image.new('RGBA',(W,h+2*b+10),(0,0,0,0)); ld=ImageDraw.Draw(lay); ld.rounded_rectangle((x-b,0,x+w+b,h+2*b),150,fill=(12,12,12,255))
    m=Image.new('L',(w*2,h*2),0); ImageDraw.Draw(m).rounded_rectangle((0,0,w*2-1,h*2-1),248,fill=255); lay.paste(s,(x,b),m.resize((w,h),Image.LANCZOS))
    im.paste(lay,(0,top),lay); im.save(R+f'en-minimal/{name}.png',optimize=True)
