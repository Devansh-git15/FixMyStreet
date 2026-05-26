const fs = require('fs');
const path = require('path');

const files = [
    'public/index.html',
    'public/properties.html',
    'public/login.html',
    'public/signup.html',
    'public/heatmap.html',
    'public/admin.html',
    'public/dashboard.html',
    'public/map.html',
    'public/profile.html',
    'public/report.html'
];

const targetDir = 'c:/Coding/VS CODE/FixMyStreet_Final';

const loaderScript = `    <script>
        // Apply theme early to prevent flash of light theme
        (function() {
            const t = localStorage.getItem('theme') || 'system';
            const isDark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
            if (isDark) document.documentElement.classList.add('dark');
            else document.documentElement.classList.remove('dark');
        })();
    </script>`;

files.forEach(file => {
    const filePath = path.join(targetDir, file);
    if (!fs.existsSync(filePath)) {
        console.error(`File not found: ${filePath}`);
        return;
    }

    let content = fs.readFileSync(filePath, 'utf8');

    // 1. Remove any existing theme-loader script pattern
    const regex = /<script>\s*\/\/\s*Apply theme early[\s\S]*?<\/script>/g;
    content = content.replace(regex, '');

    // 2. Insert the loaderScript immediately after <head>
    // Handles <head> or <head class="...">
    const headIndex = content.indexOf('<head>');
    if (headIndex !== -1) {
        content = content.slice(0, headIndex + 6) + '\n' + loaderScript + content.slice(headIndex + 6);
        console.log(`Updated head in: ${file}`);
    } else {
        const headClassIndex = content.match(/<head\s[^>]*>/);
        if (headClassIndex) {
            const insertAt = headClassIndex.index + headClassIndex[0].length;
            content = content.slice(0, insertAt) + '\n' + loaderScript + content.slice(insertAt);
            console.log(`Updated head (with class) in: ${file}`);
        } else {
            console.error(`Could not find <head> tag in ${file}`);
            return;
        }
    }

    fs.writeFileSync(filePath, content, 'utf8');
});
console.log('Done modifying HTML files.');
