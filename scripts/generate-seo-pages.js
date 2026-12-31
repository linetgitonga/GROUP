const fs = require('fs'); const path = require('path');
const dataPath = path.join(__dirname, '..', 'data', 'class.json');
const people = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
const namesList = people.map(p => esc(p.name)).join(', ');
const namesLi = people.map(p => `<li>${esc(p.name)} - ${esc(p.specialization || 'Computer Science')} - KU CS 2026</li>`).join('\n');

const seoSection = `
    <section aria-label="About Kenyatta University CS 2026" style="position:relative; padding:2rem 0;">
        <div class="container">
            <h2 style="font-family:'Josefin Sans',sans-serif; font-weight:700; text-transform:uppercase; color:var(--yb-gold);">Kenyatta University Computer Science Class of 2026</h2>
            <p style="color:var(--yb-muted); line-height:1.8;">Official yearbook for <strong>Kenyatta University School of Engineering and Technology, Department of Computing and Information Technology - Computer Science Class of 2026</strong>. ${people.length} classmates, Netcentric, Intelligent Systems, Information Systems. Graduation December 2026, Nairobi, Kenya.</p>
            <details style="margin-top:1rem; background:var(--yb-surface); border:1px solid var(--yb-border); border-radius:12px; padding:1rem;">
                <summary style="cursor:pointer; font-weight:700; color:var(--yb-primary);">View all ${people.length} classmates - Kenyatta University CS 2026 </summary>
                <p style="margin-top:1rem;">${namesList}</p>
                <ul style="columns:2; font-size:0.9rem; color:var(--yb-muted);">${namesLi}</ul>
            </details>
            <h3 style="margin-top:1.5rem; font-family:'Josefin Sans',sans-serif; font-size:1.1rem; text-transform:uppercase;">FAQ - KU CS 2026 Yearbook</h3>
            <p style="color:var(--yb-muted);"><strong>Who is in KU CS 2026?</strong> ${people.length} students: ${namesList}. See <a href="people.html">Coursemates</a> and <a href="classmates.html">full list</a>.</p>
            <p style="color:var(--yb-muted);"><strong>Where is the yearbook?</strong> <a href="https://computersci2026.vercel.app/">computersci2026.vercel.app</a> - photos, gallery, fun zone, guestbook.</p>
            <p style="color:var(--yb-muted);">Keywords: Kenyatta University Computer Science 2026, KU CS Class of 2026, School of Engineering and Technology yearbook, Kenyatta University main campus, Computer Science graduation 2026 Kenya</p>
        </div>
    </section>
`;

let indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
indexHtml = indexHtml.replace(/    <section aria-label="About[\s\S]*?<\/section>\s*\n/, '');
if (indexHtml.includes('<!-- Footer -->')) {
    indexHtml = indexHtml.replace(/<!-- Footer -->/, seoSection + '\n    <!-- Footer -->');
    fs.writeFileSync(path.join(__dirname, '..', 'index.html'), indexHtml, 'utf8');
    console.log('SEO injected into index.html');
}

const listJson = people.map((p, i) => `{"@type":"ListItem","position":${i + 1},"name":${JSON.stringify(p.name)}}`).join(',');
const html2 = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><title>Kenyatta University Computer Science 2026 Class List</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Full list ${people.length} students Kenyatta University Computer Science Class of 2026 yearbook">
<link rel="canonical" href="https://computersci2026.vercel.app/classmates.html">
<meta name="robots" content="index, follow">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"ItemList","name":"KU CS 2026","itemListElement":[${listJson}]}<\/script>
<style>body{font-family:system-ui;background:#0D0D0D;color:#E0E0E0;padding:2rem;max-width:900px;margin:auto}a{color:#E41779}li{margin:.4rem 0}</style>
</head><body>
<h1>Kenyatta University Computer Science Class of 2026 - Full List</h1>
<p><a href="/">Home</a> | <a href="people.html">Interactive Directory</a></p>
<h2>${people.length} Classmates</h2><ul>
${people.map(p => `<li><strong>${esc(p.name)}</strong> ${p.nickname ? `"${esc(p.nickname)}"` : ''} - ${esc(p.specialization)} - <a href="people.html">Profile</a></li>`).join('\n')}
</ul><p>KU School of Pure And Applied Sciences, Dept Computing and IT, Computer Science 2026 graduation Dec 2026 Nairobi Kenya</p>
</body></html>`;
fs.writeFileSync(path.join(__dirname, '..', 'classmates.html'), html2, 'utf8');
console.log('generated classmates.html');
