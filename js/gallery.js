/* ============================================
   CS 2026 — Interactive Campus Memories Gallery
   ============================================ */

(function () {
    'use strict';

    var BATCH_SIZE = 24;
    var allItems = [];
    var filteredItems = [];
    var renderedCount = 0;
    var activeType = 'all';
    var activeYear = 'all';
    var searchTerm = '';
    var currentIndex = -1;
    var lastFocusEl = null;
    var touchStartX = 0;
    var touchEndX = 0;
    var ioObserver = null;

    var wall = document.getElementById('gallery-wall');
    if (!wall) return;

    var moreWrap = document.getElementById('gallery-more-wrap');
    var loadMoreBtn = document.getElementById('gallery-load-more');
    var sentinel = document.getElementById('gallery-sentinel');
    var resultCount = document.getElementById('gallery-result-count');
    var searchInput = document.getElementById('gallery-search');
    var typeFilters = document.getElementById('gallery-filters');
    var yearFilters = document.getElementById('gallery-year-filters');
    var surpriseBtn = document.getElementById('gallery-surprise');
    var shuffleBtn = document.getElementById('gallery-shuffle');

    // Lightbox refs
    var lb = document.getElementById('mem-lightbox');
    var lbMedia = document.getElementById('lb-media');
    var lbTitle = document.getElementById('lb-title');
    var lbMeta = document.getElementById('lb-meta');
    var lbCounter = document.getElementById('lb-counter');
    var lbDownload = document.getElementById('lb-download');
    var lbClose = document.getElementById('lb-close');
    var lbPrev = document.getElementById('lb-prev');
    var lbNext = document.getElementById('lb-next');
    var lbStage = document.getElementById('lb-stage');

    function escapeHtml(str) {
        var d = document.createElement('div');
        d.textContent = str == null ? '' : String(str);
        return d.innerHTML;
    }

    // Deterministic gentle polaroid tilt between -2.6deg and +2.6deg
    function tiltForId(id) {
        var h = 0;
        for (var i = 0; i < id.length; i++) {
            h = ((h << 5) - h) + id.charCodeAt(i);
            h |= 0;
        }
        return (((Math.abs(h) % 53) - 26) / 10).toFixed(1) + 'deg';
    }

    function tapeColorForId(id) {
        var palette = [
            'rgba(228, 23, 121, 0.42)',
            'rgba(240, 165, 0, 0.45)',
            'rgba(255, 255, 255, 0.30)',
            'rgba(13, 202, 240, 0.35)'
        ];
        var sum = 0;
        for (var i = 0; i < id.length; i++) sum += id.charCodeAt(i);
        return palette[sum % palette.length];
    }

    function updateStats() {
        var photos = 0;
        var videos = 0;
        var contributors = {};
        allItems.forEach(function (it) {
            if (it.type === 'video') videos++;
            else photos++;
            if (it.credit) contributors[it.credit.toLowerCase()] = true;
        });
        var elTotal = document.getElementById('stat-total');
        var elPhotos = document.getElementById('stat-photos');
        var elVideos = document.getElementById('stat-videos');
        var elContrib = document.getElementById('stat-contributors');
        if (elTotal) elTotal.textContent = allItems.length;
        if (elPhotos) elPhotos.textContent = photos;
        if (elVideos) elVideos.textContent = videos;
        if (elContrib) elContrib.textContent = Object.keys(contributors).length;
    }

    function buildYearChips() {
        if (!yearFilters) return;
        var years = {};
        allItems.forEach(function (it) {
            if (it.year) years[it.year] = (years[it.year] || 0) + 1;
        });
        var sorted = Object.keys(years).sort();
        if (!sorted.length) {
            yearFilters.style.display = 'none';
            return;
        }
        var html = '<button type="button" class="year-chip active" data-year="all">All Years</button>';
        sorted.forEach(function (yr) {
            html += '<button type="button" class="year-chip" data-year="' + escapeHtml(yr) + '">' +
                escapeHtml(yr) + ' <span class="chip-count">' + years[yr] + '</span></button>';
        });
        yearFilters.innerHTML = html;
    }

    function applyFilters() {
        var q = searchTerm.trim().toLowerCase();
        filteredItems = allItems.filter(function (it) {
            if (activeType === 'image' && it.type !== 'image') return false;
            if (activeType === 'video' && it.type !== 'video') return false;
            if (activeType === 'featured' && !it.featured) return false;
            if (activeYear !== 'all' && it.year !== activeYear) return false;
            if (q) {
                var hay = [it.title, it.credit, it.year, it.date, it.type, it.originalExt].join(' ').toLowerCase();
                if (hay.indexOf(q) === -1) return false;
            }
            return true;
        });

        renderedCount = 0;
        wall.innerHTML = '';

        if (!filteredItems.length) {
            wall.innerHTML = '<div class="gallery-empty-state">' +
                '<i class="fa fa-photo-film mb-3" style="font-size:2.5rem;opacity:0.4;"></i>' +
                '<p class="mb-2">No memories match your filter.</p>' +
                '<button type="button" class="btn btn-outline-primary btn-sm" id="gallery-reset-filters">Reset Filters</button>' +
                '</div>';
            var resetBtn = document.getElementById('gallery-reset-filters');
            if (resetBtn) {
                resetBtn.addEventListener('click', function () {
                    activeType = 'all';
                    activeYear = 'all';
                    searchTerm = '';
                    if (searchInput) searchInput.value = '';
                    if (typeFilters) {
                        typeFilters.querySelectorAll('.filter-btn').forEach(function (b) {
                            b.classList.toggle('active', b.getAttribute('data-type') === 'all');
                        });
                    }
                    if (yearFilters) {
                        yearFilters.querySelectorAll('.year-chip').forEach(function (b) {
                            b.classList.toggle('active', b.getAttribute('data-year') === 'all');
                        });
                    }
                    applyFilters();
                });
            }
            if (moreWrap) moreWrap.style.display = 'none';
            if (resultCount) resultCount.textContent = 'Showing 0 memories';
            return;
        }

        renderNextBatch();
    }

    function createCardElement(item, index) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mem-card' + (item.featured ? ' is-featured' : '') + (item.type === 'video' ? ' is-video' : '');
        btn.style.setProperty('--tilt', tiltForId(item.id));
        btn.style.setProperty('--tape', tapeColorForId(item.id));
        btn.setAttribute('data-index', String(index));
        btn.setAttribute(
            'aria-label',
            (item.type === 'video' ? 'Play video: ' : 'View photo: ') + item.title + (item.credit ? ' by ' + item.credit : '')
        );

        var ratio = (item.width && item.height) ? (item.width + ' / ' + item.height) : (item.type === 'video' ? '16 / 9' : '4 / 3');
        var altText = item.title + (item.credit ? ' — shared by ' + item.credit : '');

        var thumbHtml;
        if (item.thumb) {
            thumbHtml = '<img src="' + encodeURI(item.thumb) + '" alt="' + escapeHtml(altText) + '" loading="lazy" decoding="async">';
        } else {
            thumbHtml = '<div class="mem-card-fallback"><i class="fa ' + (item.type === 'video' ? 'fa-film' : 'fa-image') + '"></i></div>';
        }

        var badgeHtml = '';
        if (item.type === 'video') {
            badgeHtml = '<span class="mem-play-overlay" aria-hidden="true"><i class="fa fa-play"></i></span>' +
                '<span class="mem-badge mem-badge-video"><i class="fa fa-video me-1"></i>' + escapeHtml(item.duration || 'Video') + '</span>';
        } else if (item.featured) {
            badgeHtml = '<span class="mem-badge mem-badge-featured"><i class="fa fa-star me-1"></i>Featured</span>';
        }

        var captionSub = item.year || (item.originalExt === 'heic' || item.originalExt === 'heif' ? 'Memory' : '');
        btn.innerHTML =
            '<span class="mem-tape" aria-hidden="true"></span>' +
            '<span class="mem-frame" style="aspect-ratio:' + ratio + ';">' +
                thumbHtml +
                badgeHtml +
                '<span class="mem-hover-shine" aria-hidden="true"></span>' +
            '</span>' +
            '<span class="mem-caption">' +
                '<span class="mem-caption-title">' + escapeHtml(item.title) + '</span>' +
                (captionSub ? '<span class="mem-caption-year">' + escapeHtml(captionSub) + '</span>' : '') +
            '</span>';

        var img = btn.querySelector('img');
        if (img) {
            img.addEventListener('error', function () {
                var frame = btn.querySelector('.mem-frame');
                if (frame) {
                    img.remove();
                    var fb = document.createElement('div');
                    fb.className = 'mem-card-fallback';
                    fb.innerHTML = '<i class="fa fa-image-slash" aria-hidden="true"></i><span>Preview unavailable</span>';
                    frame.insertBefore(fb, frame.firstChild);
                }
            }, { once: true });
        }

        btn.addEventListener('click', function () {
            openLightbox(index);
        });

        return btn;
    }

    function renderNextBatch() {
        var end = Math.min(renderedCount + BATCH_SIZE, filteredItems.length);
        var frag = document.createDocumentFragment();
        for (var i = renderedCount; i < end; i++) {
            frag.appendChild(createCardElement(filteredItems[i], i));
        }
        wall.appendChild(frag);
        renderedCount = end;

        if (resultCount) {
            resultCount.textContent = 'Showing ' + renderedCount + ' of ' + filteredItems.length + ' memories';
        }
        if (moreWrap) {
            moreWrap.style.display = renderedCount < filteredItems.length ? '' : 'none';
        }
    }

    function stopActiveVideo() {
        var vid = lbMedia.querySelector('video');
        if (vid) {
            try {
                vid.pause();
                vid.removeAttribute('src');
                vid.load();
            } catch (e) {}
        }
    }

    function preloadAdjacent(idx) {
        [-1, 1].forEach(function (offset) {
            var nextIdx = (idx + offset + filteredItems.length) % filteredItems.length;
            var it = filteredItems[nextIdx];
            if (it && it.type === 'image') {
                var pre = new Image();
                pre.src = encodeURI(it.src);
            }
        });
    }

    function renderLightboxItem(idx) {
        if (!filteredItems.length) return;
        currentIndex = (idx + filteredItems.length) % filteredItems.length;
        var item = filteredItems[currentIndex];

        stopActiveVideo();
        lbMedia.innerHTML = '';

        lbCounter.textContent = (currentIndex + 1) + ' / ' + filteredItems.length;
        lbTitle.textContent = item.title;
        lbDownload.href = encodeURI(item.src);
        lbDownload.setAttribute('download', item.id + (item.type === 'video' ? '.mp4' : '.jpg'));

        var chips = [];
        if (item.credit) chips.push('<span class="mem-meta-chip"><i class="fa fa-user me-1"></i>' + escapeHtml(item.credit) + '</span>');
        if (item.date) chips.push('<span class="mem-meta-chip"><i class="fa fa-calendar me-1"></i>' + escapeHtml(item.date) + '</span>');
        else if (item.year) chips.push('<span class="mem-meta-chip"><i class="fa fa-calendar me-1"></i>' + escapeHtml(item.year) + '</span>');
        if (item.type === 'video' && item.duration) chips.push('<span class="mem-meta-chip"><i class="fa fa-clock me-1"></i>' + escapeHtml(item.duration) + '</span>');
        if (item.originalExt === 'heic' || item.originalExt === 'heif') {
            chips.push('<span class="mem-meta-chip">HEIC → JPG</span>');
        } else if (item.originalExt === 'mov') {
            chips.push('<span class="mem-meta-chip">MOV → MP4</span>');
        }
        lbMeta.innerHTML = chips.join('');

        if (item.type === 'video') {
            var video = document.createElement('video');
            video.className = 'mem-lb-video';
            video.controls = true;
            video.playsInline = true;
            video.preload = 'metadata';
            if (item.thumb) video.poster = encodeURI(item.thumb);
            video.src = encodeURI(item.src);
            video.addEventListener('error', function () {
                lbMedia.innerHTML = '<div class="mem-lb-error">' +
                    '<i class="fa fa-triangle-exclamation mb-2"></i>' +
                    '<p>Sorry, this video could not be played in your browser.</p>' +
                    '<a class="btn btn-outline-light btn-sm" href="' + encodeURI(item.src) + '" download>Download MP4</a>' +
                    '</div>';
            }, { once: true });
            lbMedia.appendChild(video);
            video.play().catch(function () { /* autoplay may be blocked; user can hit play */ });
        } else {
            var img = document.createElement('img');
            img.className = 'mem-lb-img is-loading';
            img.src = encodeURI(item.src);
            img.alt = item.title + (item.credit ? ' — shared by ' + item.credit : '');
            img.addEventListener('load', function () {
                img.classList.remove('is-loading');
            });
            img.addEventListener('error', function () {
                lbMedia.innerHTML = '<div class="mem-lb-error">' +
                    '<i class="fa fa-triangle-exclamation mb-2"></i>' +
                    '<p>Sorry, this image could not be loaded.</p>' +
                    '</div>';
            }, { once: true });
            lbMedia.appendChild(img);
        }

        var showNav = filteredItems.length > 1;
        lbPrev.style.display = showNav ? '' : 'none';
        lbNext.style.display = showNav ? '' : 'none';

        preloadAdjacent(currentIndex);
    }

    function openLightbox(idx) {
        lastFocusEl = document.activeElement;
        lb.hidden = false;
        requestAnimationFrame(function () {
            lb.classList.add('is-open');
        });
        document.body.classList.add('lightbox-open');
        renderLightboxItem(idx);
        lbClose.focus();
    }

    function closeLightbox() {
        stopActiveVideo();
        lb.classList.remove('is-open');
        document.body.classList.remove('lightbox-open');
        setTimeout(function () {
            lb.hidden = true;
            lbMedia.innerHTML = '';
        }, 220);
        if (lastFocusEl && typeof lastFocusEl.focus === 'function') {
            lastFocusEl.focus();
        }
    }

    function shuffleFiltered() {
        for (var i = allItems.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = allItems[i];
            allItems[i] = allItems[j];
            allItems[j] = tmp;
        }
        applyFilters();
    }

    function bindEvents() {
        if (typeFilters) {
            typeFilters.addEventListener('click', function (e) {
                var btn = e.target.closest('.filter-btn');
                if (!btn) return;
                typeFilters.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.remove('active'); });
                btn.classList.add('active');
                activeType = btn.getAttribute('data-type');
                applyFilters();
            });
        }

        if (yearFilters) {
            yearFilters.addEventListener('click', function (e) {
                var btn = e.target.closest('.year-chip');
                if (!btn) return;
                yearFilters.querySelectorAll('.year-chip').forEach(function (b) { b.classList.remove('active'); });
                btn.classList.add('active');
                activeYear = btn.getAttribute('data-year');
                applyFilters();
            });
        }

        var searchTimer;
        if (searchInput) {
            searchInput.addEventListener('input', function () {
                var val = this.value;
                clearTimeout(searchTimer);
                searchTimer = setTimeout(function () {
                    searchTerm = val;
                    applyFilters();
                }, 150);
            });
        }

        if (shuffleBtn) {
            shuffleBtn.addEventListener('click', shuffleFiltered);
        }

        if (surpriseBtn) {
            surpriseBtn.addEventListener('click', function () {
                if (!filteredItems.length) return;
                var randIdx = Math.floor(Math.random() * filteredItems.length);
                openLightbox(randIdx);
            });
        }

        document.querySelectorAll('.gallery-view-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var view = btn.getAttribute('data-view');
                document.querySelectorAll('.gallery-view-btn').forEach(function (b) {
                    var active = b === btn;
                    b.classList.toggle('active', active);
                    b.setAttribute('aria-pressed', active ? 'true' : 'false');
                });
                wall.classList.toggle('view-polaroid', view === 'polaroid');
                wall.classList.toggle('view-masonry', view === 'masonry');
            });
        });

        if (loadMoreBtn) {
            loadMoreBtn.addEventListener('click', renderNextBatch);
        }

        if ('IntersectionObserver' in window && sentinel) {
            ioObserver = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting && renderedCount < filteredItems.length) {
                        renderNextBatch();
                    }
                });
            }, { rootMargin: '400px 0px' });
            ioObserver.observe(sentinel);
        }

        // Lightbox controls
        lbClose.addEventListener('click', closeLightbox);
        lb.querySelector('.mem-lb-backdrop').addEventListener('click', closeLightbox);
        lbPrev.addEventListener('click', function () { renderLightboxItem(currentIndex - 1); });
        lbNext.addEventListener('click', function () { renderLightboxItem(currentIndex + 1); });

        document.addEventListener('keydown', function (e) {
            if (lb.hidden) return;
            if (e.key === 'Escape') closeLightbox();
            else if (e.key === 'ArrowLeft') renderLightboxItem(currentIndex - 1);
            else if (e.key === 'ArrowRight') renderLightboxItem(currentIndex + 1);
            else if (e.key === ' ' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'VIDEO') {
                var vid = lbMedia.querySelector('video');
                if (vid) {
                    e.preventDefault();
                    if (vid.paused) vid.play(); else vid.pause();
                }
            }
        });

        if (lbStage) {
            lbStage.addEventListener('touchstart', function (e) {
                touchStartX = e.changedTouches[0].screenX;
            }, { passive: true });
            lbStage.addEventListener('touchend', function (e) {
                touchEndX = e.changedTouches[0].screenX;
                var dx = touchEndX - touchStartX;
                if (Math.abs(dx) > 55 && filteredItems.length > 1) {
                    if (dx < 0) renderLightboxItem(currentIndex + 1);
                    else renderLightboxItem(currentIndex - 1);
                }
            }, { passive: true });
        }
    }

    function init() {
        bindEvents();
        fetch('data/gallery.json?v=1')
            .then(function (r) {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.json();
            })
            .then(function (data) {
                allItems = Array.isArray(data) ? data : [];
                updateStats();
                buildYearChips();
                if (!allItems.length) {
                    wall.innerHTML = '<div class="gallery-empty-state"><p>No campus memories have been uploaded yet.</p></div>';
                    return;
                }
                applyFilters();
            })
            .catch(function (err) {
                console.warn('Could not load gallery manifest:', err);
                wall.innerHTML = '<div class="gallery-empty-state">' +
                    '<i class="fa fa-triangle-exclamation mb-3" style="font-size:2rem;color:var(--yb-gold);"></i>' +
                    '<p>Unable to load the gallery right now. Please refresh the page to try again.</p>' +
                    '</div>';
            });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
