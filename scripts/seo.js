const fs=require('fs');
const pages={
 'yearbook.html':{title:'The Yearbook - CS Class of 2026', desc:'Flip through the official Computer Science Class of 2026 interactive digital yearbook from Kenyatta University.', canonical:'https://computersci2026.vercel.app/yearbook.html'},
 'people.html':{title:'Coursemates - CS Class of 2026', desc:'Meet all Computer Science coursemates of Class of 2026, Kenyatta University - searchable profiles, bios and signatures.', canonical:'https://computersci2026.vercel.app/people.html'},
 'gallery.html':{title:'Campus Memories Gallery - CS Class of 2026', desc:'Explore photos and videos capturing four unforgettable years of Computer Science at Kenyatta University.', canonical:'https://computersci2026.vercel.app/gallery.html'},
 'class-reps.html':{title:'Class Reps - CS Class of 2026', desc:'Meet the class representatives and School President from CS Class of 2026, Kenyatta University.', canonical:'https://computersci2026.vercel.app/class-reps.html'},
 'editors-note.html':{title:"Editors Note - CS Class of 2026", desc:"Editors note for the Computer Science Class of 2026 yearbook, Kenyatta University.", canonical:'https://computersci2026.vercel.app/editors-note.html'},
 'funzone.html':{title:'Fun Zone - CS Class of 2026', desc:'Play games, vote Most Likely To, spin the wheel, guess who - CS Class of 2026 fun zone.', canonical:'https://computersci2026.vercel.app/funzone.html'},
 'guestbook.html':{title:'Guestbook - CS Class of 2026', desc:'Leave a lasting message for Computer Science Class of 2026, Kenyatta University - shared guestbook.', canonical:'https://computersci2026.vercel.app/guestbook.html'}
};
for(const [file,meta] of Object.entries(pages)){
  let html=fs.readFileSync(file,'utf8');
  // replace entire head up to first preconnect font
  const newHead = `<head>
    <meta charset="utf-8">
    <title>${meta.title}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="${meta.desc.replace(/"/g,'&quot;')}">
    <meta name="keywords" content="Kenyatta University, CS 2026, Yearbook, Class of 2026, Computer Science">
    <meta name="robots" content="index, follow">
    <meta name="theme-color" content="#E41779">
    <link rel="canonical" href="${meta.canonical}">
    <link rel="manifest" href="/manifest.json">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${meta.canonical}">
    <meta property="og:title" content="${meta.title}">
    <meta property="og:description" content="${meta.desc.replace(/"/g,'&quot;')}">
    <meta property="og:image" content="https://computersci2026.vercel.app/img/optimized/Kenyatta_University_Entrance.jpg">
    <meta property="og:site_name" content="CS 2026 Yearbook">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${meta.title}">
    <meta name="twitter:description" content="${meta.desc.replace(/"/g,'&quot;')}">
    <meta name="twitter:image" content="https://computersci2026.vercel.app/img/optimized/Kenyatta_University_Entrance.jpg">

    <link rel="preconnect" href="https://fonts.googleapis.com">`;
  html=html.replace(/<head>[\s\S]*?<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">/, newHead);
  html=html.replace(/yearbook\.css\?v=\d+/g,'yearbook.css?v=7');
  fs.writeFileSync(file,html,'utf8');
  console.log('seo',file);
}
