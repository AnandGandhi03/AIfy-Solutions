# Each line: (shot, pose, spoken words, on-screen words, [ui items as (offset seconds, html)], extra hold)
I=lambda t:f'<div class="b">{t}</div>'
def inn(o,t): return (o,'in',I(t))
def out(o,t): return (o,'out',I(t))
def ex(o,h): return (o,'full',h)
def at(d,fx,t,c=''): return f'<span class="x {c}" data-at="{d}" data-fx="{fx}">{t}</span>'
tick='<svg viewBox="0 0 64 64"><path d="M14 34 L27 47 L51 19" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>'
def rows(title,rs): return '<div class="rows"><h4>'+title+'</h4>'+''.join(f'<div class="rw"><i class="x ck {c}" data-at="{d}" data-fx="pop">{tick if c!="no" else "✕"}</i><div><b>{a}</b><small>{b}</small></div>{x}</div>' for a,b,d,c,x in rs)+'</div>'
def card(big,sub,foot): return dict(card=(big,sub,foot))
E={}
E['pipe']=dict(series="Ify's Night Shift",tag='Example call',theme='night',key=57,bpm=92,open='drip',clock='2:07 AM',
 panel=('📞','Live call','Your plumbing company · answered by Ify','2:07 AM'),end=('Your phone,','answered all night.'),
 lines=[('open','',"It's two oh seven. And that... is not supposed to drip.","The plumber's asleep.<br><b>His phone isn't.</b>",[],.15),
 ('cu','hi',"Hi, I'm Ify! I answer when the plumber can't.","Hi, I'm <b>Ify!</b><br>I answer when the plumber can't.",[],0),
 ('p','look',"First, let's stop the water. Turn off your main valve.","First, let's <b>stop the water.</b> Turn off your main valve.",[inn(-.5,"A pipe burst! Water's coming through the ceiling!"),out(.9,"Let's stop the water first. Can you turn off the main valve?")],.2),
 ('p','excite',"You did it! Now, what's the address?","You did it! Now, <b>what's the address?</b>",[inn(-.7,"Okay... it's off!"),out(.7,"Well done. What's your address?")],0),
 ('p','think',"Got it. The first slot is seven A.M.","Got it. The first slot is <b>7 AM.</b>",[inn(-.7,"14 Birch Lane"),ex(.5,rows('On-call calendar',[('7:00 AM','Open',.7,'','<em class="x" data-at="1.1" data-fx="pop">Emergency</em>'),('9:00 AM','Water heater check',.2,'no','')]))],.1),
 ('p','proud',"Booked! And the plumber gets the whole story with his coffee.","<b>Booked!</b> The plumber gets the whole story with his coffee.",[dict(o=.1,c=("Tomorrow,<br>7:00 AM","Burst pipe · 14 Birch Lane","Water already off. Job notes sent."))],.1),
 ('cu','ask',"The plumber slept. The job's booked. Want me on your phone line? Comment, IFY!","Want me on your phone line?<br>Comment <b>IFY</b>",[],.1)],
 hook2=("The plumber slept.<br><b>The job's booked.</b>",2.0))
E['clinic']=dict(series='Hand it to Ify',tag='Example clinic',theme='white',key=60,bpm=104,clock='3:10 PM',
 notif=('📅','Calendar','5:00 PM appointment cancelled'),
 panel=('🗓️','Waitlist','Your clinic · run by Ify','3:10 PM'),end=('Your calendar,','kept full.'),
 lines=[('hook','oops',"Oh no! Your five o'clock just cancelled.","Your 5 o'clock<br><b>just cancelled.</b>",[],.1),
 ('cu','lean',"An empty chair? Not on my watch!","An empty chair?<br><b>Not on my watch!</b>",[],0),
 ('p','look',"Three people wanted an earlier spot. I'll text them now.","Three people wanted an earlier spot. <b>I'll text them now.</b>",[ex(-.2,rows('Wants an earlier time',[('Grace','Physio follow-up',1.6,'','<em class="x" data-at="1.75" data-fx="pop">Texted</em>'),('Jo','Physio follow-up',1.85,'','<em class="x" data-at="2.0" data-fx="pop">Texted</em>'),('Daniel','First visit',2.1,'','<em class="x" data-at="2.25" data-fx="pop">Texted</em>')]))],.2),
 ('p','excite',"Good news! Jo wants the spot!","Good news! <b>Jo wants the spot!</b>",[out(-1.1,"Hi! A spot just opened today at 5:00 PM. Want it? Reply YES."),inn(-.1,"YES!! on my way 🙌")],.2),
 ('p','proud',"Chair filled. And I let the others know.","<b>Chair filled.</b> And I let the others know.",[dict(o=.05,c=("Today,<br>5:00 PM","Jo · Physio follow-up","Calendar updated. Waitlist told."))],.2),
 ('p','think',"Tomorrow's patients? Already reminded.","Tomorrow's patients? <b>Already reminded.</b>",[ex(-.1,rows("Tomorrow's reminders",[('9:00 AM','Confirmed',.5,'',''),('10:30 AM','Confirmed',.8,'',''),('1:00 PM','Confirmed',1.1,'','')]))],.2),
 ('cu','ask',"No phone tag. No empty chairs. Want this for your clinic? Comment, IFY!","Want this for your clinic?<br>Comment <b>IFY</b>",[],.1)],
 hook2=("No phone tag.<br><b>No empty chairs.</b>",1.95))
ai='<div class="ai"><div class="q">{q}</div><div class="x a" data-at="{d}" data-fx="pop"><h4>AI answer</h4>{a}</div></div>'
E['food']=dict(series='Hand it to Ify',tag='Example search',theme='blue',key=62,bpm=100,clock='6:42 PM',
 notif=('💬','Someone nearby is asking AI','“Where should we eat tonight?”'),
 panel=('✨','Asking an AI assistant','A hungry customer near you','6:42 PM'),end=('Easy to find.','Easy to choose.'),
 lines=[('hook','hi',"Someone nearby just asked A.I., where should we eat?","Someone nearby asked AI<br><b>“where should we eat?”</b>",[],.1),
 ('p','look',"Let's see if it picks you.","Let's see if it <b>picks you.</b>",[ex(-.1,ai.format(q=at(0,'type','best butter chicken near me, open late'),d=1.75,a='<p>1. Another restaurant</p><p>2. Another restaurant</p><p class="miss">Your restaurant: <b>not mentioned</b></p>'))],.9),
 ('cu','oops',"Ouch. Your menu's a photo. And your hours are from last year!","Your menu's a photo.<br><b>Your hours are from last year!</b>",[],.05),
 ('p','think',"A.I. can only share what it can read. So I fix that.","AI can only share what it can <b>read.</b> So I fix that.",[ex(.2,rows('Fixing your website',[('Menu in real text','Not a photo',1.2,'',''),('Hours up to date','Website and Google match',1.7,'',''),('Questions answered','Parking, halal, patio',2.2,'','')]))],.35),
 ('cu','shrug',"I can't promise you the top spot. But now, you're in the running!","I can't promise the top spot.<br><b>But now you're in the running!</b>",[],.05),
 ('cu','ask',"Want to know what A.I. says about you? Comment, IFY!","What does AI say about you?<br>Comment <b>IFY</b>",[],.1)])
stars='<div class="stars">'+''.join(at(.15+.13*i,'pop','★') for i in range(5))+'</div>'
E['auto']=dict(series='Hand it to Ify',tag='Example shop',theme='white',key=55,bpm=108,clock='4:30 PM',
 notif=('🔧','Job done',"Sam's brakes · picked up at 4:28 PM"),
 panel=('S','Sam','Your auto shop · texted by Ify','6:30 PM'),end=('Great work,','seen by everyone.'),
 lines=[('hook','excite',"Great job on those brakes! Did you ask for a review?","Great job on those brakes!<br><b>Did you ask for a review?</b>",[],.35),
 ('cu','shrug',"It's okay. Everybody forgets. I don't!","Everybody forgets.<br><b>I don't.</b>",[],0),
 ('p','look',"I text every customer. Not just the happy ones.","I text <b>every customer.</b> Not just the happy ones.",[out(.1,"Hi Sam, thanks for bringing the Civic in today! If you have a minute, an honest review helps us a lot."),ex(1.5,'<div class="lnk"><b>Leave a review</b><small>Takes about a minute</small></div>')],.3),
 ('p','excite',"Ooh, look! A new one!","Ooh, look! <b>A new one!</b>",[ex(-.5,'<div class="rev"><h4>New review · Sam</h4>'+stars+'<p>Quick, honest and a fair price. Finally found my shop!</p></div>')],.4),
 ('p','think',"I write the reply. You say okay. Done!","I write the reply. <b>You say okay.</b> Done!",[ex(.1,'<div class="rows"><h4>Reply, waiting for your OK</h4><p class="dr">'+'Thanks, Sam! Glad the Civic is stopping the way it should. See you at the next oil change.'+'</p><span class="x okb" data-at="1.5" data-fx="pop">✓ Approved</span></div>')],.35),
 ('cu','ask',"That's how people nearby find you. Want me asking for reviews? Comment, IFY!","Want me asking for reviews?<br>Comment <b>IFY</b>",[],.1)],
 hook2=("That's how people nearby<br><b>find you.</b>",1.75))
def bars(b): return '<div class="rows"><h4>Units sold last week</h4><div class="bars">'+''.join(f'<div><em class="x" data-at="{.7+.2*i}" data-fx="pop">{v}</em><i class="x {"hi" if i==0 else ""}" data-at="{.2+.2*i}" data-fx="bar" style="height:{h}px"></i><small>{n}</small></div>' for i,(n,v,h) in enumerate(b))+'</div></div>'
E['shop']=dict(series='Hand it to Ify',tag='Example numbers',theme='blue',key=59,bpm=102,clock='8:15 AM',
 notif=('📊','Monday morning','3 spreadsheets are waiting for you'),
 panel=('📊','Ask Ify','Your shop · your own numbers','8:15 AM'),end=('Ask a question.','Get an answer.'),
 lines=[('hook','oops',"Monday morning. Three spreadsheets. No, thank you!","Monday morning.<br><b>Three spreadsheets.</b>",[],.1),
 ('cu','lean',"Close them. Just ask me!","Close them.<br><b>Just ask me!</b>",[],.05),
 ('p','look',"What sold best last week? Candles! By a lot.","What sold best last week? <b>Candles!</b> By a lot.",[out(-.2,'What sold best last week?'),ex(1.0,bars([('Candles',48,250),('Mugs',31,162),('Totes',12,64)]))],.3),
 ('p','oops',"But wait. You only have six left.","But wait. You only have <b>six left.</b>",[ex(.5,'<div class="warn"><b>Candles</b><span>6 in stock</span></div>')],.2),
 ('p','proud',"So I drafted the reorder. You just say yes.","So I drafted the reorder. <b>You just say yes.</b>",[dict(o=.2,c=("Reorder<br>60 candles","Draft, ready to send","Nothing is sent until you approve it."))],.3),
 ('cu','ask',"No spreadsheets. Just answers. Want me to read your numbers? Comment, IFY!","Want me to read your numbers?<br>Comment <b>IFY</b>",[],.1)],
 hook2=("No spreadsheets.<br><b>Just answers.</b>",1.85))
E['site']=dict(series='Hand it to Ify',tag='Example website',theme='white',key=57,bpm=106,clock='7:20 PM',
 notif=('⏳','yourlandscaping.example','Still loading...'),
 panel=('🌿','Your landscaping site','Seen on a phone','7:20 PM'),end=('A website that','brings in work.'),
 lines=[('hook','wait',"Hi! I'm your next customer. I'm waiting for your website.","I'm your next customer.<br><b>Still waiting.</b>",[],.2),
 ('cu','sleepy',"Still... waiting. Okay, bye!","Still... waiting.<br><b>Okay, bye!</b>",[],.05),
 ('p','look',"Let's fix that. Fast on a phone.","Let's fix that. <b>Fast on a phone.</b>",[ex(-.2,'<div class="web"><div class="hero"><b>Lawns, hedges and patios in Surrey</b><small>Booking spring clean-ups now</small></div><div class="two"><span class="x cb" data-at="3.0" data-fx="pop">📞 Tap to call</span><span class="x cb o" data-at="3.4" data-fx="pop">Get a quote</span></div><div class="x fm" data-at="5.6" data-fx="pop"><small>New quote request</small><b>Marcus · backyard clean-up</b></div></div>')],.1),
 ('p','think',"A big call button. A quote form that works.","A big call button. <b>A quote form that works.</b>",[],.2),
 ('p','excite',"And look, a new request already!","And look, <b>a new request</b> already!",[],.1),
 ('p','proud',"I reply right away, so nobody waits again.","<b>I reply right away,</b> so nobody waits again.",[dict(o=.2,c=("New lead:<br>Marcus","Backyard clean-up · Surrey","Ify replied in seconds with two visit times."))],.2),
 ('cu','ask',"Want a website that works as hard as you do? Comment, IFY!","Want a site that works as hard as you?<br>Comment <b>IFY</b>",[],.1)])
