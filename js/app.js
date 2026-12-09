
// ฟังก์ชันเรนเดอร์ขั้นตอนกำหนดการปฏิทินหน้าแรก (index.html) จากการตั้งค่าหลังบ้าน
function renderTimeline() {
  const timelineCardsContainer = document.getElementById('timelineCardsGrid');
  if (!timelineCardsContainer) return;
  if (typeof WDSDB === 'undefined') return;

  const cfg = WDSDB.getConfig();
  const list = (cfg.timeline && Array.isArray(cfg.timeline) && cfg.timeline.length > 0)
    ? cfg.timeline
    : (typeof DEFAULT_TIMELINE !== 'undefined' ? DEFAULT_TIMELINE : []);

  const stepIcons = [
    'fa-laptop',
    'fa-clipboard-check',
    'fa-bullhorn',
    'fa-check-to-slot',
    'fa-chart-simple',
    'fa-laptop',
    'fa-trophy'
  ];

  const hasAnyHighlight = list.some(item => Boolean(item.highlight));
  const isManySteps = list.length > 5;
  const cardMinW = isManySteps ? 'min-w-0 lg:min-w-0 xl:min-w-[135px]' : 'min-w-0';
  const cardPad = isManySteps ? 'p-2 sm:p-3 xl:p-3.5' : 'p-2.5 sm:p-4 md:p-5';
  const dateSize = isManySteps ? 'text-[9.5px] sm:text-[11px] xl:text-xs' : 'text-[10px] sm:text-xs md:text-sm';
  const titleSize = isManySteps ? 'text-[11px] sm:text-[13px] xl:text-[14.5px]' : 'text-xs sm:text-sm md:text-base lg:text-[16.5px]';
  const subSize = isManySteps ? 'text-[9px] sm:text-[11px] xl:text-xs' : 'text-[9.5px] sm:text-xs md:text-[13.5px] lg:text-sm';
  const connClass = isManySteps ? 'w-1 xl:w-2' : 'w-3 xl:w-4';

  timelineCardsContainer.innerHTML = list.map((item, index) => {
    const stepNum = item.step !== undefined ? item.step : (index + 1);
    const isHighlightStep = hasAnyHighlight ? Boolean(item.highlight) : (index === 0);
    const iconClass = stepIcons[index % stepIcons.length];

    let mainTitle = item.title || '';
    let subDesc = '';
    const colonIdx = mainTitle.indexOf(':');
    if (colonIdx !== -1) {
      subDesc = mainTitle.substring(colonIdx + 1).trim();
      mainTitle = mainTitle.substring(0, colonIdx).trim();
    } else if (item.location) {
      subDesc = item.location;
    }

    const connectorHtml = index < list.length - 1
      ? `<div class="hidden lg:flex items-center justify-center ${connClass} flex-shrink-0">
           <div class="w-full h-[2px] bg-emerald-700/30"></div>
         </div>`
      : '';

    if (isHighlightStep) {
      return `
        <div class="flex-1 ${cardMinW} rounded-lg sm:rounded-xl bg-gradient-to-b from-[#10b981] to-[#059669] text-white ${cardPad} shadow-md shadow-emerald-600/25 border-2 border-emerald-300 flex flex-col justify-between relative transition-all ring-2 ring-emerald-400/20">
          <div>
            <div class="flex items-start justify-between mb-1.5 sm:mb-2">
              <span class="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white text-[#059669] font-bold text-[10px] sm:text-xs flex items-center justify-center shadow-sm">${stepNum}</span>
              <i class="fa-solid ${iconClass} text-white text-sm sm:text-lg md:text-xl drop-shadow-xs"></i>
            </div>
            <div class="${dateSize} font-bold text-[#fef08a] mb-1 leading-snug drop-shadow-xs">${escapeHTML(item.date || '')}</div>
            <div class="font-bold ${titleSize} leading-snug text-white mb-0.5 sm:mb-1 drop-shadow-xs">${escapeHTML(mainTitle)}</div>
            <div class="${subSize} text-emerald-50 leading-normal sm:leading-relaxed">${escapeHTML(subDesc)}</div>
          </div>
        </div>
        ${connectorHtml}
      `;
    }

    return `
      <div class="flex-1 ${cardMinW} rounded-lg sm:rounded-xl bg-[#f8faf9] hover:bg-white transition ${cardPad} shadow-sm border border-slate-200/90 flex flex-col justify-between relative">
        <div>
          <div class="flex items-start justify-between mb-1.5 sm:mb-2">
            <span class="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#0f2942] text-white font-bold text-[10px] sm:text-xs flex items-center justify-center">${stepNum}</span>
            <i class="fa-solid ${iconClass} text-[#156548] text-sm sm:text-lg md:text-xl"></i>
          </div>
          <div class="${dateSize} font-bold text-[#b4690e] mb-1 leading-snug">${escapeHTML(item.date || '')}</div>
          <div class="font-bold ${titleSize} leading-snug text-slate-900 mb-0.5 sm:mb-1">${escapeHTML(mainTitle)}</div>
          <div class="${subSize} text-slate-600 leading-normal sm:leading-relaxed">${escapeHTML(subDesc)}</div>
        </div>
      </div>
      ${connectorHtml}
    `;
  }).join('');
}
window.renderTimeline = renderTimeline;

// ล้าง Service Worker เก่าทั้งหมดออกจากเบราว์เซอร์ เพื่อป้องกันการแคชหน้าเว็บเก่าในมือถือ
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    navigator.serviceWorker.getRegistrations().then(registrations => {
      for (const registration of registrations) {
        registration.unregister();
      }
    }).catch(() => { });
  } catch (e) { }
}

/**
 * สคริปต์หลักสำหรับการทำงานส่วนกลาง และระบบผูกค่าการตั้งค่าแบบไดนามิก (Dynamic CMS Binding)
 */

// ฟังก์ชัน Escape HTML ป้องกัน XSS
function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// จัดรูปแบบข้อความกิจกรรมให้เน้นคำนำหน้า เช่น "เปิดรับสมัครออนไลน์:"
function formatTimelineTitle(title) {
  if (!title) return '';
  const idx = title.indexOf(':');
  if (idx !== -1) {
    const boldPart = title.substring(0, idx + 1);
    const restPart = title.substring(idx + 1);
    return `<strong>${escapeHTML(boldPart)}</strong>${escapeHTML(restPart)}`;
  }
  return escapeHTML(title);
}

// ฟังก์ชันแทนที่ข้อมูลการตั้งค่าเว็บไซต์ในทุกหน้าโดยอัตโนมัติ
function applySiteConfig() {
  if (typeof WDSDB === 'undefined') return;
  const cfg = WDSDB.getConfig();

  // 1. แทนที่ข้อความตาม data-cfg attribute ทั้งหมด
  document.querySelectorAll('[data-cfg]').forEach(el => {
    const key = el.getAttribute('data-cfg');
    if (cfg[key] !== undefined && cfg[key] !== null) {
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        el.value = cfg[key];
      } else {
        el.innerText = cfg[key];
      }
    }
  });

  // 2. แทนที่รูปตราโรงเรียนและตราสัญลักษณ์ทั้งหมด (และลบพื้นหลังสีขาวของตราให้อัตโนมัติ)
  const homeTel = document.getElementById('homeContactPhoneLink');
  if (homeTel && cfg.schoolPhone) homeTel.href = 'tel:' + String(cfg.schoolPhone).replace(/[^0-9+]/g, '');
  const homeCL = document.getElementById('homeContactList');
  if (homeCL && Array.isArray(cfg.contactList) && cfg.contactList.length) {
    const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    homeCL.className = 'grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2.5';
    homeCL.innerHTML = cfg.contactList.map(c => {
      const cleanPhone = String(c.phone || '').replace(/[^0-9+]/g, '');
      const hasPhone = !!cleanPhone;
      return `
      <div class="bg-slate-50 hover:bg-emerald-50/40 rounded-lg px-2.5 py-2 sm:p-3 border border-slate-200/80 hover:border-emerald-300 transition-all flex items-center justify-between gap-2 shadow-2xs hover:shadow ${hasPhone ? 'cursor-pointer' : ''}"
        ${hasPhone ? `onclick="if(!event.target.closest('a')) window.location.href='tel:${cleanPhone}';"` : ''}
        title="${hasPhone ? 'กดเพื่อโทรออก: ' + esc(c.phone) : ''}">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <div class="w-7 h-7 sm:w-9 sm:h-9 rounded-full ${hasPhone ? 'bg-emerald-700' : 'bg-[#16325c]'} text-white flex items-center justify-center flex-shrink-0 text-xs sm:text-sm shadow-xs">
            <i class="fa-solid fa-user-tie"></i>
          </div>
          <div class="min-w-0 flex-1">
            <div class="font-bold text-[#16325c] text-xs sm:text-sm leading-tight truncate">${esc(c.name)}</div>
            ${c.position ? `<div class="text-slate-500 text-[10px] sm:text-xs leading-tight truncate">${esc(c.position)}</div>` : ''}
          </div>
        </div>
        ${hasPhone ? `
          <a href="tel:${cleanPhone}" class="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-md text-[10px] sm:text-xs font-semibold shadow-xs transition active:scale-95 flex-shrink-0 whitespace-nowrap" onclick="event.stopPropagation()">
            <i class="fa-solid fa-phone-volume text-[9px] sm:text-[10px]"></i>
            <span>${esc(c.phone)}</span>
          </a>
        ` : `
          <span class="text-[10px] text-slate-400 italic flex-shrink-0">ไม่มีเบอร์</span>
        `}
      </div>`;
    }).join('');
  }
  const fallbackLogo = 'assets/images/school-logo-transparent.png';
  let logo1 = cfg.schoolLogo || fallbackLogo;
  if (!logo1 || typeof logo1 !== 'string' || logo1.includes('iVBORw0KGgoAAASUhEUgAAACgAAAAyCAYAAAAus5mQ') || (logo1.startsWith('data:image/png;base64,iVBORw') && logo1.length < 5000)) {
    logo1 = fallbackLogo;
  }
  const logo2 = cfg.schoolLogo2 !== undefined ? cfg.schoolLogo2 : (typeof DEFAULT_LOGO_2 !== 'undefined' ? DEFAULT_LOGO_2 : '');
  const logo3 = cfg.schoolLogo3 !== undefined ? cfg.schoolLogo3 : (typeof DEFAULT_LOGO_3 !== 'undefined' ? DEFAULT_LOGO_3 : '');

  const applyTransparentLogoToNodes = (selector, src, altText) => {
    const nodes = document.querySelectorAll(selector);
    if (!nodes.length) return;
    if (!src) {
      nodes.forEach(el => el.classList.add('hidden'));
      return;
    }
    const renderImg = (cleanSrc) => {
      nodes.forEach(el => {
        el.classList.remove('hidden');
        if (el.tagName === 'IMG') {
          el.src = cleanSrc;
          el.onerror = function () {
            this.onerror = null;
            this.src = fallbackLogo;
          };
        } else {
          el.innerHTML = `<img src="${cleanSrc}" class="w-full h-full object-contain" alt="${altText}" onerror="this.onerror=null; this.src='${fallbackLogo}';">`;
        }
      });
    };

    // หากเป็นไฟล์ PNG โปร่งใสอยู่แล้ว หรือเป็นไฟล์ Asset ไม่ต้องนำไปเข้า Canvas เพื่อป้องกันปัญหา CORS บนมือถือ
    if (src.includes('transparent') || src.endsWith('.png') || src.startsWith('data:image/svg')) {
      renderImg(src);
      return;
    }

    removeImageBackground(src, renderImg);
  };

  applyTransparentLogoToNodes('[data-cfg-logo]', logo1, 'ตราประจำโรงเรียน');
  applyTransparentLogoToNodes('[data-cfg-logo2]', logo2, 'ตราสัญลักษณ์ที่ 2');
  applyTransparentLogoToNodes('[data-cfg-logo3]', logo3, 'ตราสัญลักษณ์ที่ 3');

  // 2.5 อัปเดตรูปภาพพื้นหลังแบนเนอร์ส่วนหัว (Hero Banner Background & Position/Zoom/Fit + รองรับ Cloud Media Bin)
  const fallbackHero = typeof DEFAULT_HERO_BANNER_IMAGE !== 'undefined' ? DEFAULT_HERO_BANNER_IMAGE : 'assets/images/hero-school-photo.jpg';
  const rawHeroBg = cfg.heroBannerImage || fallbackHero;
  const posX = cfg.heroBannerPosX !== undefined ? cfg.heroBannerPosX : 99;
  const posY = cfg.heroBannerPosY !== undefined ? cfg.heroBannerPosY : 50;
  const zoom = cfg.heroBannerZoom !== undefined ? cfg.heroBannerZoom : 100;

  const applyHeroBgNodes = (imgSrc) => {
    const finalSrc = imgSrc || fallbackHero;
    const fit = cfg.heroBannerFit || ((finalSrc.endsWith('.png') || finalSrc.includes('data:image/png')) ? 'contain' : 'cover');
    document.querySelectorAll('.hero-banner-bg').forEach(el => {
      el.style.backgroundColor = '#0b2444';
      el.style.backgroundImage = `url('${finalSrc}')`;
      el.style.backgroundRepeat = 'no-repeat';

      if (fit === 'contain') {
        const zoomPct = zoom || 100;
        el.style.backgroundSize = zoomPct === 100 ? 'contain' : `auto ${zoomPct}%`;
        el.style.backgroundPosition = `${posX}% ${posY}%`;
      } else {
        const zoomPct = Math.max(100, Number(zoom) || 100);
        el.style.backgroundSize = zoomPct === 100 ? 'cover' : `${zoomPct}% auto`;
        el.style.backgroundPosition = `${posX}% ${posY}%`;
      }
    });
  };

  if (typeof resolveCloudMediaImage === 'function') {
    const resolvedHero = resolveCloudMediaImage(rawHeroBg, (loadedData) => applyHeroBgNodes(loadedData));
    applyHeroBgNodes(resolvedHero || fallbackHero);
  } else {
    applyHeroBgNodes(rawHeroBg);
  }

  // 3. อัปเดต Title ของแท็บเบราว์เซอร์
  if (cfg.schoolName) {
    if (document.title.includes('โรงเรียน')) {
      document.title = document.title.replace(/โรงเรียน[^\s|]+/g, cfg.schoolName);
    } else {
      document.title = `${document.title} | ${cfg.schoolName}`;
    }
  }

  // 4. อัปเดตปีการศึกษาในจุดที่ระบุ
  document.querySelectorAll('.cfg-year').forEach(el => {
    el.innerText = cfg.academicYear;
  });

  // 5. เรนเดอร์การ์ดและตารางกำหนดการปฏิทินการเลือกตั้งหน้าแรก (index.html)
  const list = (cfg.timeline && Array.isArray(cfg.timeline) && cfg.timeline.length > 0)
    ? cfg.timeline
    : (typeof DEFAULT_TIMELINE !== 'undefined' ? DEFAULT_TIMELINE : []);

  renderTimeline();

  const timelineTbody = document.getElementById('timelineTableBody');
  if (timelineTbody) {
    timelineTbody.innerHTML = list.map((item, index) => {
      const stepNum = item.step !== undefined ? item.step : (index + 1);
      const isHighlight = Boolean(item.highlight);
      const rowClass = isHighlight ? 'bg-emerald-50/80 font-medium' : '';
      const dateClass = isHighlight ? 'font-bold text-[#065f46]' : 'text-slate-800';

      return `
        <tr class="${rowClass}">
          <td class="p-2.5 text-center font-bold text-slate-800">${stepNum}</td>
          <td class="p-2.5 ${dateClass}">
            ${escapeHTML(item.date || '')}
            ${isHighlight ? '<span class="hidden sm:inline-block ml-1.5 text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-bold border border-emerald-300">★ ช่วงสำคัญ</span>' : ''}
          </td>
          <td class="p-2.5 text-slate-800 leading-relaxed">${formatTimelineTitle(item.title || '')}</td>
          <td class="p-2.5 text-slate-700">${escapeHTML(item.location || '')}</td>
        </tr>
      `;
    }).join('');
  }

  // 6. เรนเดอร์รายการระเบียบและเกณฑ์การรับสมัคร (Tab 2) และหน้าการ์ดยื่นใบสมัคร (Tab 3)
  renderRulesAndApplyContent(cfg);
}

function renderRulesAndApplyContent(cfg) {
  // ฟังก์ชันจัดรูปแบบบรรทัดระเบียบการให้มีระยะห่างบรรทัดกระชับ ชิดกันอย่างเหมาะสม อ่านง่าย สบายตา
  const formatRuleItem = (line) => {
    const raw = String(line || '').trim();
    if (!raw) return '';

    // 1. ข้อย่อยแบบมีตัวเลขนำหน้า (เช่น "1 ...", "1. ...", "10 ...")
    const numMatch = raw.match(/^([0-9๑-๙]+)[\.\)]?\s+(.*)$/);
    if (numMatch) {
      const num = numMatch[1];
      const content = numMatch[2].trim();
      return `
        <div class="flex items-start space-x-2 py-0.5 text-slate-800 leading-snug sm:leading-normal">
          <span class="inline-flex items-center justify-end font-semibold text-[#16325c] w-6 flex-shrink-0 text-xs sm:text-sm md:text-[14.5px]">${num}.</span>
          <div class="flex-1 text-xs sm:text-sm md:text-[14.5px] text-slate-800">${formatTimelineTitle(content)}</div>
        </div>
      `;
    }

    // 2. ข้อย่อยแตกรายละเอียด (เช่น "ดังต่อไปนี้ ...")
    if (raw.startsWith('ดังต่อไปนี้')) {
      return `
        <div class="pl-8 sm:pl-9 py-0.5 text-slate-600 text-[11.5px] sm:text-xs md:text-[13.5px] leading-snug sm:leading-normal">
          <span class="text-amber-700 font-bold mr-1">↳</span>${formatTimelineTitle(raw)}
        </div>
      `;
    }

    // 3. หัวข้อย่อยระดับหมวด (เช่น "คุณสมบัติของผู้สมัครรับเลือกตั้ง...")
    if (raw.includes('คุณสมบัติของผู้สมัคร') || raw.includes('เกณฑ์คุณสมบัติ')) {
      return `
        <div class="font-bold text-[#16325c] text-xs sm:text-sm md:text-[15px] pt-2 pb-0.5 mt-2 border-t border-slate-200/90 flex items-center space-x-1.5">
          <i class="fa-solid fa-list-check text-emerald-600 text-xs mr-1"></i>
          <span>${formatTimelineTitle(raw)}</span>
        </div>
      `;
    }

    // 4. ข้อกำหนดที่มีเครื่องหมายโคลอน : (เช่น "ระดับชั้น:", "ครูที่ปรึกษา:", "ความยินยอม:", "สังกัดคณะสี:")
    if (raw.includes(':')) {
      const parts = raw.split(':');
      const label = parts[0].trim();
      const rest = parts.slice(1).join(':').trim();
      const isFooter = label.includes('ครูที่ปรึกษา') || label.includes('ความยินยอม');
      const containerClass = isFooter
        ? 'mt-2 pt-2 border-t border-slate-100/90 py-0.5'
        : 'py-0.5';
      return `
        <div class="${containerClass} text-slate-800 text-xs sm:text-sm md:text-[14.5px] leading-snug sm:leading-normal">
          <strong class="text-[#16325c] font-semibold">${label}:</strong> <span>${formatTimelineTitle(rest)}</span>
        </div>
      `;
    }

    // 5. ข้อความทั่วไป
    return `
      <div class="py-0.5 text-slate-800 text-xs sm:text-sm md:text-[14.5px] leading-snug sm:leading-normal">
        ${formatTimelineTitle(raw)}
      </div>
    `;
  };

  const rulesSections = [
    {
      key: 'council',
      pdfBoxId: 'rulesCouncilPdfBox',
      listBoxId: 'rulesCouncilOl',
      rulesList: cfg.rulesCouncilList,
      descField: 'rulesCouncilPdfDesc',
      btnField: 'rulesCouncilPdfBtnText',
      urlField: 'rulesCouncilPdfUrl',
      dataField: 'rulesCouncilPdfData',
      nameField: 'rulesCouncilPdfFileName',
      sizeField: 'rulesCouncilPdfFileSize',
      defaultDesc: 'ดาวน์โหลด/เปิดอ่านประกาศรับสมัคร คุณสมบัติ และหลักเกณฑ์ผู้ลงสมัครประธานสภานักเรียน (ไฟล์ PDF)'
    },
    {
      key: 'color',
      pdfBoxId: 'rulesColorPdfBox',
      listBoxId: 'rulesColorOl',
      rulesList: cfg.rulesColorList,
      descField: 'rulesColorPdfDesc',
      btnField: 'rulesColorPdfBtnText',
      urlField: 'rulesColorPdfUrl',
      dataField: 'rulesColorPdfData',
      nameField: 'rulesColorPdfFileName',
      sizeField: 'rulesColorPdfFileSize',
      defaultDesc: 'ดาวน์โหลด/เปิดอ่านประกาศรับสมัคร คุณสมบัติ และหลักเกณฑ์ผู้ลงสมัครประธานคณะสี 5 คณะสี (ไฟล์ PDF)'
    }
  ];

  const rulesMode = cfg.rulesDisplayMode === 'text' ? 'text' : 'pdf';
  const sanitizeUrl = typeof sanitizePdfHref === 'function' ? sanitizePdfHref : (u) => String(u || '').trim();

  const buildRulePdfCardHtml = (sec) => {
    const desc = (cfg[sec.descField] || sec.defaultDesc || '').trim();
    const btnText = (cfg[sec.btnField] || 'เปิดอ่านประกาศรับสมัคร (PDF)').trim();
    const extUrl = sanitizeUrl(cfg[sec.urlField]);
    const fileData = cfg[sec.dataField] || '';
    const fileName = (cfg[sec.nameField] || `ประกาศรับสมัคร_${sec.key}.pdf`).trim();
    const fileSize = (cfg[sec.sizeField] || '').trim();

    let statusBadgeHtml = '';
    let actionHtml = '';

    if (extUrl) {
      statusBadgeHtml = `
        <div class="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] sm:text-xs font-medium">
          <i class="fa-solid fa-link text-emerald-600"></i>
          <span>พร้อมเปิดอ่านจากลิงก์เอกสาร PDF ออนไลน์</span>
        </div>
      `;
      actionHtml = `
        <div class="flex flex-wrap items-center justify-end gap-2">
          <a href="${escapeHTML(extUrl)}" target="_blank" rel="noopener noreferrer"
            class="btn-gov-primary text-xs sm:text-sm py-2.5 px-4 inline-flex items-center justify-center whitespace-nowrap shadow-sm flex-shrink-0">
            <i class="fa-solid fa-file-pdf mr-2"></i>
            <span>${escapeHTML(btnText)}</span>
            <i class="fa-solid fa-arrow-up-right-from-square ml-2 text-[11px] opacity-80"></i>
          </a>
          <a href="${escapeHTML(extUrl)}" download="${escapeHTML(fileName)}" target="_blank" rel="noopener noreferrer"
            class="btn-gov-outline text-xs sm:text-sm py-2.5 px-3.5 inline-flex items-center justify-center whitespace-nowrap flex-shrink-0">
            <i class="fa-solid fa-download mr-1.5"></i>
            <span>ดาวน์โหลด PDF</span>
          </a>
        </div>
      `;
    } else if (fileData) {
      statusBadgeHtml = `
        <div class="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] sm:text-xs font-medium max-w-full">
          <i class="fa-solid fa-file-check text-emerald-600 flex-shrink-0"></i>
          <span class="truncate">${escapeHTML(fileName)}${fileSize ? ` (${escapeHTML(fileSize)})` : ''}</span>
        </div>
      `;
      actionHtml = `
        <div class="flex flex-wrap items-center justify-end gap-2">
          <a href="#open-pdf-${sec.key}" onclick="return openRulesSectionPdf(event, '${sec.key}', false)"
            class="btn-gov-primary text-xs sm:text-sm py-2.5 px-4 inline-flex items-center justify-center whitespace-nowrap shadow-sm flex-shrink-0">
            <i class="fa-solid fa-file-pdf mr-2"></i>
            <span>${escapeHTML(btnText)}</span>
            <i class="fa-solid fa-arrow-up-right-from-square ml-2 text-[11px] opacity-80"></i>
          </a>
          <button type="button" onclick="return openRulesSectionPdf(event, '${sec.key}', true)"
            class="btn-gov-outline text-xs sm:text-sm py-2.5 px-3.5 inline-flex items-center justify-center whitespace-nowrap flex-shrink-0">
            <i class="fa-solid fa-download mr-1.5"></i>
            <span>ดาวน์โหลด PDF</span>
          </button>
        </div>
      `;
    } else {
      statusBadgeHtml = `
        <div class="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] sm:text-xs font-medium">
          <i class="fa-solid fa-clock text-amber-600"></i>
          <span>รอผู้ดูแลระบบแนบลิงก์ไฟล์ประกาศ PDF</span>
        </div>
      `;
      actionHtml = `
        <button type="button" onclick="showRulesPdfUnavailable()"
          class="btn-gov-outline text-xs sm:text-sm py-2.5 px-4 text-slate-600 border-dashed inline-flex items-center justify-center whitespace-nowrap flex-shrink-0">
          <i class="fa-regular fa-file-pdf mr-2 text-red-500"></i>
          <span>รออัปเดตลิงก์ PDF</span>
        </button>
      `;
    }

    return `
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/90 hover:bg-slate-50 border border-slate-200 rounded-lg p-4 sm:p-5 transition">
        <div class="flex items-start gap-3 sm:gap-4 min-w-0">
          <div class="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center flex-shrink-0 text-red-600 text-xl sm:text-2xl shadow-2xs">
            <i class="fa-solid fa-file-pdf"></i>
          </div>
          <div class="min-w-0">
            <div class="text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed font-medium">
              ${escapeHTML(desc)}
            </div>
            ${statusBadgeHtml}
          </div>
        </div>
        <div class="flex items-center justify-end md:justify-center flex-shrink-0">
          ${actionHtml}
        </div>
      </div>
    `;
  };

  rulesSections.forEach(sec => {
    const pdfBox = document.getElementById(sec.pdfBoxId);
    const listBox = document.getElementById(sec.listBoxId);
    if (rulesMode === 'text') {
      if (pdfBox) pdfBox.classList.add('hidden');
      if (listBox) {
        listBox.classList.remove('hidden');
        if (Array.isArray(sec.rulesList)) {
          listBox.innerHTML = sec.rulesList.map(formatRuleItem).filter(Boolean).join('');
        }
      }
    } else {
      if (listBox) listBox.classList.add('hidden');
      if (pdfBox) {
        pdfBox.classList.remove('hidden');
        pdfBox.innerHTML = buildRulePdfCardHtml(sec);
      }
    }
  });

  // เรนเดอร์รายการเอกสารประกอบการรับสมัครในหมวดที่ 3 ของแท็บที่ 2 (ให้เปิดดูและดาวน์โหลดได้โดยตรง)
  const rulesDocsBox = document.getElementById('rulesDocumentsListBox');
  if (rulesDocsBox) {
    const docsList = Array.isArray(cfg.documentsList) && cfg.documentsList.length > 0
      ? cfg.documentsList
      : (typeof DEFAULT_DOCUMENTS_LIST !== 'undefined' ? DEFAULT_DOCUMENTS_LIST : []);
    if (!docsList.length) {
      rulesDocsBox.innerHTML = '<div class="text-xs sm:text-sm text-slate-500 py-3 text-center">ยังไม่มีรายการเอกสารในระบบ</div>';
    } else {
      rulesDocsBox.innerHTML = docsList.map((doc, idx) => {
        const title = escapeHTML(doc.title || `เอกสารรายการที่ ${idx + 1}`);
        const desc = escapeHTML(doc.desc || '');
        const fileSrc = (typeof resolveDocumentUploadSource === 'function')
          ? resolveDocumentUploadSource(doc)
          : (doc.fileData || doc.cloudBinRef || doc.fileUrl || '');
        const actType = (doc.actionType === 'consent' && (doc.btnText === 'เปิดอ่านคู่มือ' || (doc.title && doc.title.includes('คู่มือการใช้งาน'))))
          ? 'manual'
          : doc.actionType;
        const isCloudOrData = fileSrc && (fileSrc.startsWith('cloudbins:') || fileSrc.startsWith('data:'));

        let buttonsHtml = '';
        if (actType === 'manual') {
          buttonsHtml = `
            <a href="manual.html" target="_blank" rel="noopener noreferrer"
              class="btn-gov-primary text-xs py-2 px-3 inline-flex items-center justify-center whitespace-nowrap shadow-2xs">
              <i class="fa-solid fa-book-open mr-1.5"></i>เปิดดูคู่มือ
            </a>`;
        } else if (actType === 'custom_link' && doc.fileUrl) {
          buttonsHtml = `
            <a href="${escapeHTML(doc.fileUrl)}" target="_blank" rel="noopener noreferrer"
              class="btn-gov-primary text-xs py-2 px-3 inline-flex items-center justify-center whitespace-nowrap shadow-2xs">
              <i class="fa-solid fa-arrow-up-right-from-square mr-1.5"></i>เปิดดูลิงก์
            </a>`;
        } else if (fileSrc) {
          const safeName = escapeHTML(doc.fileName || `${doc.title || 'document'}.pdf`);
          if (isCloudOrData) {
            buttonsHtml = `
              <button type="button" onclick="openOrDownloadDocFile(event, WDSDB.getConfig().documentsList[${idx}], '${safeName}', false)"
                class="btn-gov-primary text-xs py-2 px-3 inline-flex items-center justify-center whitespace-nowrap shadow-2xs">
                <i class="fa-regular fa-eye mr-1.5"></i>เปิดดู
              </button>
              <button type="button" onclick="openOrDownloadDocFile(event, WDSDB.getConfig().documentsList[${idx}], '${safeName}', true)"
                class="btn-gov-outline text-xs py-2 px-3 inline-flex items-center justify-center whitespace-nowrap">
                <i class="fa-solid fa-download mr-1.5"></i>ดาวน์โหลด
              </button>`;
          } else {
            buttonsHtml = `
              <a href="${encodeURI(fileSrc)}" target="_blank" rel="noopener noreferrer"
                class="btn-gov-primary text-xs py-2 px-3 inline-flex items-center justify-center whitespace-nowrap shadow-2xs">
                <i class="fa-regular fa-eye mr-1.5"></i>เปิดดู
              </a>
              <a href="${encodeURI(fileSrc)}" download="${safeName}"
                class="btn-gov-outline text-xs py-2 px-3 inline-flex items-center justify-center whitespace-nowrap">
                <i class="fa-solid fa-download mr-1.5"></i>ดาวน์โหลด
              </a>`;
          }
        } else if (actType === 'print_council' || actType === 'print_color') {
          const t = actType === 'print_council' ? 'council' : 'color';
          buttonsHtml = `
            <a href="print-application.html?type=${t}&blank=1" target="_blank" rel="noopener noreferrer"
              class="btn-gov-primary text-xs py-2 px-3 inline-flex items-center justify-center whitespace-nowrap shadow-2xs">
              <i class="fa-solid fa-print mr-1.5"></i>เปิดดู / พิมพ์ A4
            </a>`;
        } else {
          buttonsHtml = `
            <a href="documents.html"
              class="btn-gov-outline text-xs py-2 px-3 inline-flex items-center justify-center whitespace-nowrap">
              <i class="fa-regular fa-folder-open mr-1.5"></i>เปิดในหน้าเอกสาร
            </a>`;
        }

        return `
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/90 hover:bg-slate-50 border border-slate-200 rounded-lg p-3.5 transition">
            <div class="flex items-start gap-3 min-w-0">
              <div class="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0 text-sm">
                <i class="fa-regular fa-file-lines"></i>
              </div>
              <div class="min-w-0">
                <div class="text-xs sm:text-sm font-bold text-slate-800">${idx + 1}. ${title}</div>
                ${desc ? `<div class="text-[11px] sm:text-xs text-slate-500 mt-0.5 line-clamp-2">${desc}</div>` : ''}
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-end gap-2 shrink-0">
              ${buttonsHtml}
            </div>
          </div>`;
      }).join('');
    }
  }

  // เรนเดอร์ส่วนรูปภาพประชาสัมพันธ์ (PR) ในแท็บที่ 2 (ด้านบนหรือด้านล่างหมวดที่ 1–2)
  renderRulesPrGallery(cfg);

  // รายการสรุปในการ์ดยื่นใบสมัครสภานักเรียน (Tab 3)
  const applyCouncilBulletsEl = document.getElementById('applyCouncilBulletsBox');
  if (applyCouncilBulletsEl && Array.isArray(cfg.applyCouncilBullets)) {
    const cYear = cfg.councilAgreementYear || cfg.academicYear;
    applyCouncilBulletsEl.innerHTML = cfg.applyCouncilBullets.map(b => {
      let text = String(b || '');
      if (cYear && /ข้อตกลงสภานักเรียน\s*ปีการศึกษา\s*\d+/.test(text)) {
        text = text.replace(/(ข้อตกลงสภานักเรียน\s*ปีการศึกษา\s*)\d+/, `$1${cYear}`);
      }
      return `<div>• ${escapeHTML(text)}</div>`;
    }).join('');
  }

  // ป้ายรายชื่อคณะสีในการ์ดยื่นใบสมัครคณะสี (Tab 3)
  const applyColorTagsEl = document.getElementById('applyColorTagsBox');
  if (applyColorTagsEl && cfg.applyColorHousesText) {
    const tagStyles = [
      'bg-blue-50 text-blue-800 border-blue-200',
      'bg-yellow-50 text-yellow-800 border-yellow-300',
      'bg-red-50 text-red-800 border-red-200',
      'bg-orange-50 text-orange-800 border-orange-200',
      'bg-purple-50 text-purple-800 border-purple-200'
    ];
    const items = cfg.applyColorHousesText.split(',').map(s => s.trim()).filter(Boolean);
    applyColorTagsEl.innerHTML = items.map((t, i) => {
      const style = tagStyles[i % tagStyles.length];
      return `<span class="px-2 py-0.5 ${style} border rounded">${escapeHTML(t)}</span>`;
    }).join('');
  }

  // รายการสรุปในการ์ดยื่นใบสมัครคณะสี (Tab 3)
  const applyColorBulletsEl = document.getElementById('applyColorBulletsBox');
  if (applyColorBulletsEl && Array.isArray(cfg.applyColorBullets)) {
    const kYear = cfg.colorAgreementYear || cfg.academicYear;
    applyColorBulletsEl.innerHTML = cfg.applyColorBullets.map(b => {
      let text = String(b || '');
      if (kYear && /ข้อตกลงสภานักเรียน\s*ปีการศึกษา\s*\d+/.test(text)) {
        text = text.replace(/(ข้อตกลงสภานักเรียน\s*ปีการศึกษา\s*)\d+/, `$1${kYear}`);
      }
      return `<div>• ${escapeHTML(text)}</div>`;
    }).join('');
  }

  // ควบคุมสถานะเปิด/ปิดรับสมัครสภานักเรียน
  const applyCouncilBtn = document.querySelector('a[href="apply-council.html"], a[data-apply-role="council"]');
  if (applyCouncilBtn) {
    applyCouncilBtn.setAttribute('data-apply-role', 'council');
    if (cfg.applyCouncilIsOpen === false) {
      applyCouncilBtn.setAttribute('href', 'javascript:void(0)');
      applyCouncilBtn.className = 'btn-gov-gray w-full flex items-center justify-center gap-2 text-center text-xs sm:text-sm md:text-base py-2.5 sm:py-3 px-3 leading-snug shadow-sm opacity-90 cursor-not-allowed';
      applyCouncilBtn.innerHTML = `<i class="fa-solid fa-lock text-rose-500 flex-shrink-0"></i> <span>${escapeHTML(cfg.applyCouncilCloseNotice || 'ปิดรับสมัครเลือกตั้งประธานสภานักเรียนแล้ว')}</span>`;
    } else {
      applyCouncilBtn.setAttribute('href', 'apply-council.html');
      applyCouncilBtn.className = 'btn-gov-primary w-full text-center text-xs sm:text-sm md:text-base py-2.5 sm:py-3 shadow-sm';
      applyCouncilBtn.innerHTML = `<i class="fa-solid fa-file-pen mr-2"></i> <span data-cfg="applyCouncilBtnText">${escapeHTML(cfg.applyCouncilBtnText || 'เข้าสู่แบบฟอร์มสมัครสภานักเรียน (10 ตำแหน่ง)')}</span>`;
    }
  }

  // ควบคุมสถานะเปิด/ปิดรับสมัครประธานคณะสี
  const applyColorBtn = document.querySelector('a[href="apply-color.html"], a[data-apply-role="color"]');
  if (applyColorBtn) {
    applyColorBtn.setAttribute('data-apply-role', 'color');
    if (cfg.applyColorIsOpen === false) {
      applyColorBtn.setAttribute('href', 'javascript:void(0)');
      applyColorBtn.className = 'btn-gov-gray w-full flex items-center justify-center gap-2 text-center text-xs sm:text-sm md:text-base py-2.5 sm:py-3 px-3 leading-snug shadow-sm opacity-90 cursor-not-allowed';
      applyColorBtn.innerHTML = `<i class="fa-solid fa-lock text-rose-500 flex-shrink-0"></i> <span>${escapeHTML(cfg.applyColorCloseNotice || 'ปิดรับสมัครเลือกตั้งประธานคณะสีแล้ว')}</span>`;
    } else {
      applyColorBtn.setAttribute('href', 'apply-color.html');
      applyColorBtn.className = 'btn-gov-gold w-full text-center text-xs sm:text-sm md:text-base py-2.5 sm:py-3 shadow-sm';
      applyColorBtn.innerHTML = `<i class="fa-solid fa-file-pen mr-2"></i> <span data-cfg="applyColorBtnText">${escapeHTML(cfg.applyColorBtnText || 'เข้าสู่แบบฟอร์มสมัครประธานคณะสี (5 สี)')}</span>`;
    }
  }

  // ตรวจสอบหน้ากรอกฟอร์มจริง (apply-council.html / apply-color.html) หากปิดรับสมัคร
  if (typeof window !== 'undefined' && window.location) {
    if (window.location.pathname.includes('apply-council.html') && cfg.applyCouncilIsOpen === false) {
      const lockBox = document.getElementById('councilFormLockBanner');
      if (!lockBox) {
        const form = document.querySelector('form');
        if (form) {
          const banner = document.createElement('div');
          banner.id = 'councilFormLockBanner';
          banner.className = 'p-4 bg-rose-50 border-2 border-rose-300 rounded-lg text-rose-800 text-xs sm:text-sm font-semibold mb-4 flex items-center justify-between gap-3 shadow-sm';
          banner.innerHTML = `<div class="flex items-center gap-2"><i class="fa-solid fa-lock text-rose-600 text-lg"></i><span>${escapeHTML(cfg.applyCouncilCloseNotice || 'ขณะนี้ปิดรับสมัครแล้ว')}</span></div><a href="index.html" class="btn-gov-outline text-xs px-2.5 py-1 whitespace-nowrap">กลับหน้าหลัก</a>`;
          form.prepend(banner);
          const submitBtn = form.querySelector('button[type="submit"]');
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-50', 'cursor-not-allowed');
            submitBtn.innerHTML = '<i class="fa-solid fa-lock mr-2"></i> ปิดรับสมัครแล้ว';
          }
        }
      }
    }
    if (window.location.pathname.includes('apply-color.html') && cfg.applyColorIsOpen === false) {
      const lockBox = document.getElementById('colorFormLockBanner');
      if (!lockBox) {
        const form = document.querySelector('form');
        if (form) {
          const banner = document.createElement('div');
          banner.id = 'colorFormLockBanner';
          banner.className = 'p-4 bg-rose-50 border-2 border-rose-300 rounded-lg text-rose-800 text-xs sm:text-sm font-semibold mb-4 flex items-center justify-between gap-3 shadow-sm';
          banner.innerHTML = `<div class="flex items-center gap-2"><i class="fa-solid fa-lock text-rose-600 text-lg"></i><span>${escapeHTML(cfg.applyColorCloseNotice || 'ขณะนี้ปิดรับสมัครแล้ว')}</span></div><a href="index.html" class="btn-gov-outline text-xs px-2.5 py-1 whitespace-nowrap">กลับหน้าหลัก</a>`;
          form.prepend(banner);
          const submitBtn = form.querySelector('button[type="submit"]');
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-50', 'cursor-not-allowed');
            submitBtn.innerHTML = '<i class="fa-solid fa-lock mr-2"></i> ปิดรับสมัครแล้ว';
          }
        }
      }
    }
  }
}

// รายชื่อโรงเรียนในสหวิทยาเขตนวสิรินครินทร์ พร้อมไอคอนตราสัญลักษณ์จำลองสีประจำโรงเรียน
const CONSORTIUM_SCHOOLS = [
  { name: 'โรงเรียนเตรียมอุดมศึกษาพัฒนาการ', color: '#db2777', sub: '#1d4ed8', url: 'https://www.tup.ac.th' },
  { name: 'โรงเรียนสายน้ำผึ้ง ในพระอุปถัมภ์ฯ', color: '#92400e', sub: '#f59e0b', url: 'https://www.sainampeung.ac.th' },
  { name: 'โรงเรียนมัธยมวัดธาตุทอง', color: '#ca8a04', sub: '#ffffff', url: 'https://www.mtt.ac.th' },
  { name: 'โรงเรียนพระโขนงพิทยาลัย', color: '#eab308', sub: '#1e3a8a', url: 'https://www.pkp.ac.th' },
  { name: 'โรงเรียนสิริรัตนาธร', color: '#dc2626', sub: '#2563eb', url: 'https://www.srt.ac.th' },
  { name: 'โรงเรียนปทุมคงคา', color: '#1e40af', sub: '#f43f5e', url: 'https://www.patumkongka.ac.th' },
  { name: 'โรงเรียนศรีพฤฒา', color: '#f59e0b', sub: '#10b981', url: 'https://www.sripruetta.ac.th' },
  { name: 'โรงเรียนราชดำริ', color: '#eab308', sub: '#3b82f6', url: 'https://www.rajdamri.ac.th' }
];

function renderSchoolInfoFooter(cfg) {
  const container = document.getElementById('schoolNetworkAndMapSection');
  if (!container) return;

  const schoolName = cfg.schoolName || 'โรงเรียนวชิรธรรมสาธิต';
  const address = cfg.schoolAddress || 'เลขที่ 1253 ซอยวชิรธรรมสาธิต 57 ถนนสุขุมวิท 101/1 แขวงบางจาก เขตพระโขนง กรุงเทพมหานคร 10260';
  const officeHours = cfg.councilOfficeHours || 'กรุณาติดต่อในวันและเวลาราชการ (วันจันทร์ ถึง วันศุกร์ | ตั้งแต่เวลา 08.30 - 16.30 น.)';
  const email = cfg.councilEmail || 'wtstudentcouncil@gclass.wt.ac.th';
  const councilPhone = cfg.councilPhone || '084-3530359 (ประธานสภานักเรียน)';
  const schoolPhone = cfg.schoolPhone || '02-7462834 (กลุ่มบริหารกิจการนักเรียน)';
  const website = cfg.schoolWebsite || 'https://www.wt.ac.th';
  const mapQuery = encodeURIComponent(schoolName + ' ซอยวชิรธรรมสาธิต 57 บางจาก พระโขนง');

  const schoolsHtml = CONSORTIUM_SCHOOLS.map(s => `
    <a href="${s.url}" target="_blank" rel="noopener noreferrer"
       class="flex items-center space-x-3 py-2 px-1 border-b border-slate-300/80 hover:bg-white/70 transition group">
      <div class="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm border border-slate-300 bg-white overflow-hidden">
        <svg viewBox="0 0 40 40" class="w-6 h-6">
          <circle cx="20" cy="20" r="18" fill="${s.color}" opacity="0.15"/>
          <circle cx="20" cy="20" r="14" fill="none" stroke="${s.color}" stroke-width="2"/>
          <path d="M20,6 L24,16 L20,24 L16,16 Z" fill="${s.color}"/>
          <path d="M11,24 C11,31 29,31 29,24 Z" fill="${s.sub === '#ffffff' ? s.color : s.sub}"/>
        </svg>
      </div>
      <span class="text-xs sm:text-[13px] font-medium text-slate-700 group-hover:text-[#0019d4] transition">${escapeHTML(s.name)}</span>
    </a>
  `).join('');

  container.innerHTML = `
    <div class="bg-[#efefef] border-t border-slate-300 py-8 px-4 sm:px-6 text-slate-800">
      <div class="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        <!-- คอลัมน์ซ้าย: สหวิทยาเขตนวสิรินครินทร์ (4 cols) -->
        <div class="lg:col-span-4">
          <div class="border-b-2 border-teal-700 mb-3">
            <div class="inline-block bg-[#0014d6] text-white font-bold text-sm sm:text-base px-5 py-1.5 tracking-wide">
              สหวิทยาเขตนวสิรินครินทร์
            </div>
          </div>
          <div class="divide-y divide-slate-300/60">
            ${schoolsHtml}
          </div>
        </div>

        <!-- คอลัมน์ขวา: ตำแหน่งที่ตั้ง แผนที่ และข้อมูลการติดต่อ (8 cols) -->
        <div class="lg:col-span-8">
          <div class="border-b-2 border-teal-700 mb-4 max-w-md">
            <div class="inline-block bg-[#0014d6] text-white font-bold text-sm sm:text-base px-6 py-1.5 tracking-wide">
              ตำแหน่งที่ตั้ง
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <!-- Google Maps Embed -->
            <div class="md:col-span-6 bg-white border border-slate-300 shadow-sm overflow-hidden rounded-sm">
              <iframe
                title="แผนที่ที่ตั้ง ${escapeHTML(schoolName)}"
                src="https://maps.google.com/maps?q=${mapQuery}&t=&z=15&ie=UTF8&iwloc=&output=embed"
                width="100%"
                height="270"
                style="border:0; display:block;"
                allowfullscreen=""
                loading="lazy"
                referrerpolicy="no-referrer-when-downgrade">
              </iframe>
            </div>

            <!-- ข้อมูลที่อยู่และสำนักงานสภานักเรียน -->
            <div class="md:col-span-6 space-y-4 text-xs sm:text-[13px] leading-relaxed">
              <div>
                <h3 class="text-base sm:text-lg font-bold text-[#0014d6] mb-1">${escapeHTML(schoolName)}</h3>
                <p class="text-slate-700">${escapeHTML(address)}</p>
              </div>

              <div>
                <h4 class="text-sm sm:text-base font-bold text-[#0014d6] mb-1">สำนักงานสภานักเรียน</h4>
                <p class="text-slate-700">${escapeHTML(officeHours)}</p>
                <p class="text-slate-700 mt-1">Email : <a href="mailto:${escapeHTML(email)}" class="hover:underline text-slate-800">${escapeHTML(email)}</a></p>
                <p class="text-slate-700">Tel : ${escapeHTML(councilPhone)}</p>
                <p class="text-slate-700">Tel : ${escapeHTML(schoolPhone)}</p>
              </div>

              <div class="pt-1">
                <a href="${escapeHTML(website)}" target="_blank" rel="noopener noreferrer"
                   class="inline-flex items-center space-x-2.5 bg-[#e63956] hover:bg-[#d02845] text-white font-bold text-xs sm:text-sm px-4 py-2 rounded-md shadow-sm transition">
                  <span class="tracking-wider">WEBSITE</span>
                  <span class="w-6 h-6 rounded-full bg-white text-[#e63956] flex items-center justify-center text-xs">
                    <i class="fa-solid fa-globe"></i>
                  </span>
                </a>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  `;
}

// รับฟังการเปลี่ยนแปลงการตั้งค่าข้ามหน้าต่าง (Cross-Tab Live Sync)
// ทำให้เมื่อเปิดหน้าบ้านและหลังบ้านคู่กัน พอหลังบ้านกดบันทึก หน้าบ้านจะเปลี่ยนทันทีโดยไม่ต้องรีเฟรช!
window.addEventListener('storage', (e) => {
  if (e.key === (typeof STORAGE_KEYS !== 'undefined' ? STORAGE_KEYS.CONFIG : 'wds_election_config_2570')) {
    applySiteConfig();
    showToast('ข้อมูลเว็บไซต์ได้รับการอัปเดตจากระบบหลังบ้านแล้ว', 'info');
  }
});

// ฟังก์ชันลบพื้นหลังสีขาวหรือสีพื้นหลังรอบตราสัญลักษณ์ให้อัตโนมัติ (Transparent PNG)
function removeImageBackground(dataUrl, callback) {
  if (!dataUrl || dataUrl.startsWith('data:image/svg') || dataUrl.includes('transparent') || dataUrl.endsWith('.png')) {
    callback(dataUrl);
    return;
  }
  try {
    const img = new Image();
    if (!dataUrl.startsWith('data:')) {
      img.crossOrigin = 'Anonymous';
    }
    img.onload = function () {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;

        // ตรวจจับสีมุมภาพและสีขาวจัดเพื่อลบพื้นหลังออกให้โปร่งใส
        const r0 = d[0], g0 = d[1], b0 = d[2], a0 = d[3];
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          const isNearWhite = (r > 235 && g > 235 && b > 235);
          const isNearCornerBg = a0 > 200 && Math.abs(r - r0) < 22 && Math.abs(g - g0) < 22 && Math.abs(b - b0) < 22;
          if (isNearWhite || isNearCornerBg) {
            d[i + 3] = 0;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        callback(canvas.toDataURL('image/png'));
      } catch (e) {
        console.warn('Canvas background removal skipped:', e);
        callback(dataUrl);
      }
    };
    img.onerror = function () {
      callback(dataUrl);
    };
    img.src = dataUrl;
  } catch (err) {
    callback(dataUrl);
  }
}

// ฟังก์ชันย่อขนาดไฟล์รูปภาพด้วย HTML5 Canvas จากภาพต้นฉบับโดยตรง (เลือก WebP/JPEG ที่คมที่สุดภายในงบขนาดไฟล์)
function compressImageForStorage(fileOrDataUri, maxDim, quality, isPng, onComplete, maxLen = 45000) {
  try {
    const img = new Image();
    img.onload = () => {
      const origW = img.naturalWidth || img.width;
      const origH = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      const encodeFromOriginal = (dimLimit, q, asPng) => {
        let w = origW;
        let h = origH;
        if (w > dimLimit || h > dimLimit) {
          if (w > h) {
            h = Math.round((h * dimLimit) / w);
            w = dimLimit;
          } else {
            w = Math.round((w * dimLimit) / h);
            h = dimLimit;
          }
        }
        canvas.width = Math.max(1, w);
        canvas.height = Math.max(1, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        if (asPng) {
          const pngOut = canvas.toDataURL('image/png');
          if (pngOut.length <= maxLen) return pngOut;
          try {
            const webpOut = canvas.toDataURL('image/webp', Math.max(0.75, q));
            if (webpOut.startsWith('data:image/webp') && webpOut.length <= maxLen) return webpOut;
          } catch (e) { }
          return pngOut;
        }

        const jpegOut = canvas.toDataURL('image/jpeg', q);
        let best = jpegOut;
        try {
          const webpOut = canvas.toDataURL('image/webp', q);
          if (webpOut.startsWith('data:image/webp') && webpOut.length < jpegOut.length) {
            best = webpOut;
          }
        } catch (e) { }
        return best;
      };

      let curDim = maxDim;
      let curQ = quality;
      let outputData = encodeFromOriginal(curDim, curQ, isPng);

      if (isPng) {
        while (outputData.length > maxLen && curDim > 180) {
          curDim = Math.max(180, Math.round(curDim * 0.78));
          outputData = encodeFromOriginal(curDim, curQ, true);
        }
        if (outputData.length > maxLen) {
          outputData = encodeFromOriginal(curDim, 0.80, false);
        }
      } else {
        // คงความคมชัดพิกเซลเดิมก่อน ค่อยๆ ปรับ quality แล้วจึงค่อยลดความกว้างเมื่อจำเป็นจริง
        let guard = 0;
        while (outputData.length > maxLen && guard < 12) {
          guard++;
          if (curQ > 0.68) {
            curQ = Math.max(0.65, Number((curQ - 0.06).toFixed(2)));
          } else if (curDim > 560) {
            curDim = Math.max(560, Math.round(curDim * 0.85));
          } else if (curQ > 0.50) {
            curQ = Math.max(0.50, Number((curQ - 0.06).toFixed(2)));
          } else {
            break;
          }
          outputData = encodeFromOriginal(curDim, curQ, false);
        }
      }
      onComplete(outputData);
    };
    img.onerror = () => onComplete(fileOrDataUri);
    img.src = fileOrDataUri;
  } catch (e) {
    onComplete(fileOrDataUri);
  }
}

// แปลงไฟล์รูปภาพเป็น Base64 พร้อมบีบอัดอัตโนมัติ
function handleImageUpload(inputElement, previewImgElement, hiddenInputElement, callback, autoRemoveBg = false) {
  if (inputElement.files && inputElement.files[0]) {
    const file = inputElement.files[0];

    if (file.size > 10 * 1024 * 1024) {
      alert('ขนาดไฟล์รูปภาพใหญ่เกินไป กรุณาเลือกไฟล์ขนาดไม่เกิน 10MB');
      inputElement.value = '';
      return;
    }

    const isHero = hiddenInputElement && hiddenInputElement.id === 'settingHeroBannerData';
    const isPng = !isHero && (file.type === 'image/png');
    const maxDim = isHero ? 1280 : 360;
    const quality = isHero ? 0.80 : 0.85;
    const maxLen = isHero ? 48000 : 25000;

    const reader = new FileReader();
    reader.onload = function (e) {
      const rawData = e.target.result;

      compressImageForStorage(rawData, maxDim, quality, isPng, (compressedData) => {
        const applyResult = (finalData) => {
          const finish = (safeData) => {
            if (previewImgElement) {
              previewImgElement.src = safeData;
              if (!isHero) {
                previewImgElement.classList.remove('hidden');
              }
            }
            if (hiddenInputElement) {
              hiddenInputElement.value = safeData;
            }
            if (typeof callback === 'function') {
              callback(safeData);
            }
          };

          if (!isHero && safeDataTooBig(finalData, 28000)) {
            compressImageForStorage(finalData, 220, 0.8, finalData.startsWith('data:image/png'), finish, 26000);
          } else {
            finish(finalData);
          }
        };

        function safeDataTooBig(d, limit) {
          return typeof d === 'string' && d.startsWith('data:') && d.length > limit;
        }

        if (autoRemoveBg) {
          removeImageBackground(compressedData, applyResult);
        } else {
          applyResult(compressedData);
        }
      }, maxLen);
    };
    reader.readAsDataURL(file);
  }
}

// ====== ระบบอัปโหลดและบีบอัดรูปถ่ายนักเรียนสำหรับมือถือทุกรุ่น (iOS Safari / Android / HEIC / LINE In-App Browser) ======
window._wdsUploadedPhotos = window._wdsUploadedPhotos || {};
window._wdsPendingPhotoPromises = window._wdsPendingPhotoPromises || new Map();
window._wdsPhotoUploading = false;

function loadHeicConverterOnDemand() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (typeof window.heic2any === 'function') return Promise.resolve(window.heic2any);
  if (window._wdsHeicPromise) return window._wdsHeicPromise;
  window._wdsHeicPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
    s.onload = () => resolve(typeof window.heic2any === 'function' ? window.heic2any : null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
  return window._wdsHeicPromise;
}

async function waitForPendingStudentPhotos() {
  if (!window._wdsPendingPhotoPromises || window._wdsPendingPhotoPromises.size === 0) return;
  await Promise.allSettled(Array.from(window._wdsPendingPhotoPromises.values()));
}
window.waitForPendingStudentPhotos = waitForPendingStudentPhotos;

function compressStudentPhotoFile(file) {
  return new Promise((resolve) => {
    const encodeImageSource = (source, origW, origH) => {
      const drawAt = (dimLimit, q) => {
        let w = origW || 360;
        let h = origH || 450;
        if (w > dimLimit || h > dimLimit) {
          if (w > h) {
            h = Math.max(1, Math.round((h * dimLimit) / w));
            w = dimLimit;
          } else {
            w = Math.max(1, Math.round((w * dimLimit) / h));
            h = dimLimit;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(source, 0, 0, w, h);
        return canvas.toDataURL('image/jpeg', q);
      };

      // ความคมชัดระดับงานพิมพ์ 1.5 นิ้วบนกระดาษ A4 (~25-45 KB/รูป บน Vercel Blob ไม่ติดเพดาน 100KB)
      let out = drawAt(480, 0.82);
      if (out.length > 90000) out = drawAt(400, 0.76);
      if (out.length > 70000) out = drawAt(340, 0.70);
      return out;
    };

    const tryDecodeBlob = (targetBlob, allowHeicFallback) => {
      const fallbackWithFileReader = () => {
        try {
          const reader = new FileReader();
          reader.onload = function (e) {
            const rawData = e.target?.result || '';
            if (!rawData) {
              if (allowHeicFallback) return tryHeicConversion();
              return resolve('');
            }
            const img = new Image();
            img.onload = function () {
              try {
                resolve(encodeImageSource(img, img.naturalWidth || img.width, img.naturalHeight || img.height));
              } catch (err) {
                resolve(rawData.startsWith('data:image/') ? rawData : '');
              }
            };
            img.onerror = function () {
              if (allowHeicFallback) return tryHeicConversion();
              resolve('');
            };
            img.src = rawData;
          };
          reader.onerror = function () {
            if (allowHeicFallback) return tryHeicConversion();
            resolve('');
          };
          reader.readAsDataURL(targetBlob);
        } catch (err) {
          resolve('');
        }
      };

      const fallbackWithImageBitmap = () => {
        if (typeof createImageBitmap === 'function') {
          createImageBitmap(targetBlob).then(bitmap => {
            try {
              const out = encodeImageSource(bitmap, bitmap.width, bitmap.height);
              if (typeof bitmap.close === 'function') bitmap.close();
              resolve(out);
            } catch (err) {
              fallbackWithFileReader();
            }
          }).catch(() => {
            fallbackWithFileReader();
          });
        } else {
          fallbackWithFileReader();
        }
      };

      const tryHeicConversion = async () => {
        try {
          const heic2any = await loadHeicConverterOnDemand();
          if (!heic2any) return resolve('');
          const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.85 });
          const jpegBlob = Array.isArray(converted) ? converted[0] : converted;
          if (jpegBlob) {
            return tryDecodeBlob(jpegBlob, false);
          }
        } catch (e) { }
        resolve('');
      };

      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        try {
          const objUrl = URL.createObjectURL(targetBlob);
          const img = new Image();
          img.onload = function () {
            try {
              const out = encodeImageSource(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
              URL.revokeObjectURL(objUrl);
              resolve(out);
            } catch (err) {
              URL.revokeObjectURL(objUrl);
              fallbackWithImageBitmap();
            }
          };
          img.onerror = function () {
            URL.revokeObjectURL(objUrl);
            const isHeic = /heic|heif/i.test(file.type || '') || /\.(heic|heif)$/i.test(file.name || '');
            if (allowHeicFallback && isHeic) {
              tryHeicConversion();
            } else {
              fallbackWithImageBitmap();
            }
          };
          img.src = objUrl;
          return;
        } catch (e) {
          fallbackWithImageBitmap();
          return;
        }
      }

      fallbackWithImageBitmap();
    };

    tryDecodeBlob(file, true);
  });
}
window.compressStudentPhotoFile = compressStudentPhotoFile;

function handleStudentPhotoSelect(input, key) {
  if (!input || !input.files || !input.files[0]) return;
  const file = input.files[0];

  if (file.size > 20 * 1024 * 1024) {
    alert('ไฟล์รูปภาพมีขนาดใหญ่เกิน 20MB กรุณาเลือกรูปภาพขนาดเล็กลง');
    try { input.value = ''; } catch (e) { }
    return;
  }

  window._wdsPhotoUploading = true;

  const placeholderNow = document.getElementById(`placeholder_${key}`);
  const origPlaceholderHtml = placeholderNow ? (placeholderNow.dataset.origHtml || placeholderNow.innerHTML) : '';
  if (placeholderNow) {
    if (!placeholderNow.dataset.origHtml) placeholderNow.dataset.origHtml = origPlaceholderHtml;
    placeholderNow.classList.remove('hidden');
    placeholderNow.innerHTML = `
      <i class="fa-solid fa-spinner fa-spin text-xl text-blue-600 mb-1"></i>
      <div class="text-[11px] font-semibold text-blue-700">กำลังอัปโหลดรูป...</div>
    `;
  }

  const taskPromise = (async () => {
    try {
      const compressedData = await compressStudentPhotoFile(file);
      try { input.value = ''; } catch (e) { }

      if (!compressedData || typeof compressedData !== 'string' || !compressedData.startsWith('data:image/') || compressedData.length < 100) {
        const ph = document.getElementById(`placeholder_${key}`);
        if (ph && origPlaceholderHtml) ph.innerHTML = origPlaceholderHtml;
        alert('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาเลือกรูปภาพชนิด JPG หรือ PNG หรือใช้กล้องถ่ายรูปใหม่ค่ะ');
        return;
      }

      // แสดงตัวอย่างรูปถ่ายบนหน้าจอทันทีจากไฟล์บีบอัดในเครื่อง
      let finalPhotoValue = compressedData;
      window._wdsUploadedPhotos[key] = finalPhotoValue;

      const img = document.getElementById(`preview_${key}`);
      const ph = document.getElementById(`placeholder_${key}`);
      const hiddenInput = document.getElementById(`photoData_${key}`);
      const btnSpan = document.getElementById(`photoBtnText_${key}`);

      if (ph) {
        if (origPlaceholderHtml) ph.innerHTML = origPlaceholderHtml;
        ph.classList.add('hidden');
      }
      if (img) {
        img.src = compressedData;
        img.classList.remove('hidden');
      }
      if (hiddenInput) {
        hiddenInput.value = finalPhotoValue;
      }
      if (btnSpan) {
        btnSpan.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-blue-600 mr-1"></i> กำลังบันทึกขึ้นระบบ...';
      }

      // อัปโหลดขึ้น Vercel Blob ทันทีเบื้องหลัง เพื่อให้ได้ลิงก์ HTTPS ถาวรที่แสดงผลได้ทุกเครื่อง 100%
      if (typeof uploadPrImageToCloudBin === 'function') {
        const upRes = await uploadPrImageToCloudBin(compressedData, 'photos', `student-${key}`);
        if (upRes && upRes.ok && (upRes.url || upRes.uri)) {
          finalPhotoValue = upRes.url || upRes.uri;
          window._wdsUploadedPhotos[key] = finalPhotoValue;
          const latestHidden = document.getElementById(`photoData_${key}`);
          if (latestHidden) latestHidden.value = finalPhotoValue;
        }
      }

      const latestBtn = document.getElementById(`photoBtnText_${key}`);
      if (latestBtn) {
        latestBtn.innerHTML = '<i class="fa-solid fa-check text-emerald-600 mr-1"></i> เปลี่ยนรูปถ่าย';
      }
      if (typeof scheduleSaveCouncilDraft === 'function') scheduleSaveCouncilDraft();
      if (typeof scheduleSaveColorDraft === 'function') scheduleSaveColorDraft();
      if (typeof showToast === 'function') {
        showToast('แนบรูปถ่ายเรียบร้อยแล้ว', 'success');
      }
    } finally {
      window._wdsPendingPhotoPromises.delete(key);
      window._wdsPhotoUploading = window._wdsPendingPhotoPromises.size > 0;
    }
  })();

  window._wdsPendingPhotoPromises.set(key, taskPromise);
}
window.handleStudentPhotoSelect = handleStudentPhotoSelect;

// ฟังก์ชันแสดง Toast Notification ทางการ
let _govToastInTimer = null;
let _govToastOutTimer = null;
let _govToastRemoveTimer = null;

function showToast(message, type = 'success') {
  if (_govToastInTimer) { clearTimeout(_govToastInTimer); _govToastInTimer = null; }
  if (_govToastOutTimer) { clearTimeout(_govToastOutTimer); _govToastOutTimer = null; }
  if (_govToastRemoveTimer) { clearTimeout(_govToastRemoveTimer); _govToastRemoveTimer = null; }

  const oldToast = document.getElementById('govToast');
  if (oldToast) oldToast.remove();

  const toast = document.createElement('div');
  toast.id = 'govToast';
  const bgColor = type === 'success' ? 'bg-[#15803d]' : (type === 'error' ? 'bg-red-800' : 'bg-[#1e3a8a]');
  toast.className = `fixed bottom-5 right-5 z-[9999] text-white px-5 py-3 rounded-lg shadow-2xl text-xs sm:text-sm font-semibold flex items-center space-x-2.5 transition-all duration-300 transform translate-y-6 opacity-0 ${bgColor} font-formal border border-white/20`;

  const icon = type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-triangle-exclamation' : 'fa-circle-info');
  toast.innerHTML = `
    <i class="fa-solid ${icon} text-base sm:text-lg"></i>
    <span>${message}</span>
  `;

  document.body.appendChild(toast);

  _govToastInTimer = setTimeout(() => {
    toast.classList.remove('translate-y-6', 'opacity-0');
  }, 30);

  _govToastOutTimer = setTimeout(() => {
    toast.classList.add('translate-y-6', 'opacity-0');
    _govToastRemoveTimer = setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// การดาวน์โหลดไฟล์ข้อมูลเป็น CSV ภาษาไทย UTF-8
function exportToCSV(filename, rows) {
  const processRow = function (row) {
    let finalVal = '';
    for (let j = 0; j < row.length; j++) {
      let innerValue = row[j] === null || row[j] === undefined ? '' : row[j].toString();
      if (row[j] instanceof Date) {
        innerValue = row[j].toLocaleString();
      }
      let result = innerValue.replace(/"/g, '""');
      if (result.search(/("|,|\n)/g) >= 0)
        result = '"' + result + '"';
      if (j > 0)
        finalVal += ',';
      finalVal += result;
    }
    return finalVal + '\n';
  };

  let csvFile = '\uFEFF';
  for (let i = 0; i < rows.length; i++) {
    csvFile += processRow(rows[i]);
  }

  const blob = new Blob([csvFile], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  if (link.download !== undefined) {
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

// ซิงค์ข้อมูลกับคลาวด์อัตโนมัติเมื่อเปิดเว็บ (มือถือ ↔ คอมพิวเตอร์)
window.addEventListener('wds-cloud-synced', (e) => {
  if (typeof applySiteConfig === 'function') applySiteConfig();
  if (typeof renderTimeline === 'function') renderTimeline();
  if (typeof renderPositionForms === 'function') renderPositionForms();
  if (typeof renderDocumentsPage === 'function') renderDocumentsPage();
  if (typeof renderApplication === 'function') renderApplication();
  if (typeof initApplyManagerPage === 'function') {
    initApplyManagerPage();
    if (typeof renderPreview === 'function') renderPreview();
  }
});

// ฟังก์ชันดึงข้อมูลล่าสุดจากระบบกลางอัตโนมัติ
function triggerAutoSync() {
  if (typeof applySiteConfig === 'function') applySiteConfig();
  if (typeof renderTimeline === 'function') renderTimeline();
  if (typeof renderDocumentsPage === 'function') renderDocumentsPage();
  if (typeof WDSDB !== 'undefined') {
    if (typeof WDSDB.syncFromCloud === 'function') WDSDB.syncFromCloud();
    if (typeof WDSDB.syncApplicationsFromCloud === 'function') WDSDB.syncApplicationsFromCloud();
  }
}

// ซิงค์อัตโนมัติเมื่อผู้ใช้สลับกลับมาเปิดหน้าเว็บ (มือถือ / แท็บเล็ต / คอมพิวเตอร์)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') triggerAutoSync();
});
window.addEventListener('focus', triggerAutoSync);
window.addEventListener('pageshow', (event) => {
  // รันเสมอแม้เป็นการเปิดจาก Back-Forward Cache (bfcache) ใน Safari/iOS
  triggerAutoSync();
});

// รันผูกค่าการตั้งค่าอัตโนมัติเมื่อเอกสารโหลด พร้อมซิงค์ข้อมูลล่าสุดจากคลาวด์
window.addEventListener('DOMContentLoaded', () => {
  initTopLiveClockBar();
  initHomeLiveStatsAndCountdown();
  applySiteConfig();
  triggerAutoSync();
});

let _wdsHomeCountdownInterval = null;
function updateHomeLiveStats() {
  const cEl = document.getElementById('homeStatCouncilCount');
  const kEl = document.getElementById('homeStatColorCount');
  const tEl = document.getElementById('homeStatTotalCount');
  if (!cEl || !kEl || !tEl || typeof WDSDB === 'undefined') return;
  const councilCount = (WDSDB.getCouncilList() || []).length;
  const colorCount = (WDSDB.getColorList() || []).length;
  cEl.textContent = councilCount;
  kEl.textContent = colorCount;
  tEl.textContent = councilCount + colorCount;
}
window.updateHomeLiveStats = updateHomeLiveStats;

function initHomeLiveStatsAndCountdown() {
  updateHomeLiveStats();
  window.addEventListener('wds-apps-synced', updateHomeLiveStats);
  window.addEventListener('wds-cloud-synced', updateHomeLiveStats);

  // ดึงข้อมูลใบสมัครล่าสุดจากคลาวด์อัตโนมัติเฉพาะเมื่อเปิดดูแท็บตรวจสอบสถานะอยู่บนหน้าจอ (ทุก 60 วินาที)
  setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const isAdminPage = typeof window !== 'undefined' && window.location && window.location.pathname.includes('admin');
    if (isAdminPage) return; // หน้าแอดมินมีระบบซิงค์แยกทุก 60 วินาทีอยู่แล้ว
    const statusTab = document.getElementById('contentStatus');
    const isStatusVisible = statusTab && !statusTab.classList.contains('hidden');
    if (isStatusVisible && typeof WDSDB !== 'undefined' && typeof WDSDB.syncApplicationsFromCloud === 'function') {
      WDSDB.syncApplicationsFromCloud().catch(() => { });
    }
  }, 60000);

  const dEl = document.getElementById('cdDays');
  const hEl = document.getElementById('cdHours');
  const mEl = document.getElementById('cdMins');
  const sEl = document.getElementById('cdSecs');
  if (!dEl || !hEl || !mEl || !sEl) return;

  const formatThaiDeadlineText = (dateObj) => {
    try {
      const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
      const d = dateObj.getDate();
      const m = thaiMonths[dateObj.getMonth()];
      const y = dateObj.getFullYear() + 543;
      const hh = String(dateObj.getHours()).padStart(2, '0');
      const mm = String(dateObj.getMinutes()).padStart(2, '0');
      return `สิ้นสุด ${d} ${m} ${y} เวลา ${hh}:${mm} น.`;
    } catch (e) {
      return 'สิ้นสุด 2 ธันวาคม 2569 เวลา 16:00 น.';
    }
  };

  const getTargetDeadlineMs = () => {
    const cfg = (typeof WDSDB !== 'undefined' && WDSDB.getConfig) ? WDSDB.getConfig() : {};
    const raw = (cfg && cfg.countdownDeadline) ? String(cfg.countdownDeadline).trim() : '2026-12-02T16:00';
    const normalized = raw.includes('+') || raw.endsWith('Z')
      ? raw
      : (raw.length === 16 ? `${raw}:00+07:00` : `${raw}+07:00`);
    const parsed = new Date(normalized);
    const ms = parsed.getTime();
    if (!isNaN(ms)) {
      const targetTxtEl = document.getElementById('homeCountdownTargetText');
      if (targetTxtEl) targetTxtEl.textContent = formatThaiDeadlineText(parsed);
      return ms;
    }
    return new Date('2026-12-02T16:00:00+07:00').getTime();
  };

  const tick = () => {
    const targetMs = getTargetDeadlineMs();
    const diff = targetMs - Date.now();
    const lbl = document.getElementById('homeCountdownLabel');
    if (diff <= 0) {
      dEl.textContent = '00';
      hEl.textContent = '00';
      mEl.textContent = '00';
      sEl.textContent = '00';
      if (lbl) lbl.textContent = 'ปิดรับสมัครออนไลน์แล้ว';
      return;
    }
    if (lbl && lbl.textContent === 'ปิดรับสมัครออนไลน์แล้ว') {
      lbl.textContent = 'นับถอยหลังปิดรับสมัครออนไลน์';
    }
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    dEl.textContent = String(days).padStart(2, '0');
    hEl.textContent = String(hours).padStart(2, '0');
    mEl.textContent = String(mins).padStart(2, '0');
    sEl.textContent = String(secs).padStart(2, '0');
  };

  tick();
  if (_wdsHomeCountdownInterval) clearInterval(_wdsHomeCountdownInterval);
  _wdsHomeCountdownInterval = setInterval(tick, 1000);
}

// ========================================================
// แถบแสดงวันที่และเวลาปัจจุบันแบบ Real-time ด้านบนสุดของเว็บไซต์
// รูปแบบ: 📅 วันพุธที่ 18 พฤศจิกายน พ.ศ. 2569  |  🕒 08:45:33 น.
// ========================================================
let _wdsLiveClockInterval = null;
function initTopLiveClockBar() {
  if (typeof document === 'undefined' || !document.body) return;

  // ไม่สร้างซ้ำหากมีอยู่แล้ว
  let bar = document.getElementById('wdsLiveClockBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'wdsLiveClockBar';
    bar.className = 'w-full bg-white text-slate-700 border-b border-slate-200 h-8 flex items-center select-none no-print print:hidden relative z-40';
    bar.innerHTML = `
      <div class="max-w-7xl w-full mx-auto px-3 sm:px-6 h-full flex items-center justify-center sm:justify-end gap-2.5 sm:gap-3 text-[11px] sm:text-xs font-medium tracking-wide">
        <div class="flex items-center gap-1.5 text-slate-700">
          <i class="fa-regular fa-calendar text-slate-500 text-xs"></i>
          <span id="wdsLiveClockDate">กำลังโหลดวันที่...</span>
        </div>
        <div class="w-px h-3.5 bg-slate-300"></div>
        <div class="flex items-center gap-1.5 text-slate-800">
          <i class="fa-regular fa-clock text-slate-500 text-xs"></i>
          <span id="wdsLiveClockTime" class="font-bold tracking-wider tabular-nums">--:--:-- น.</span>
        </div>
      </div>
    `;
    document.body.insertBefore(bar, document.body.firstChild);
  }

  const updateClock = () => {
    const now = new Date();
    const dateEl = document.getElementById('wdsLiveClockDate');
    const timeEl = document.getElementById('wdsLiveClockTime');
    if (!dateEl || !timeEl) return;

    try {
      let formattedDate = new Intl.DateTimeFormat('th-TH', {
        timeZone: 'Asia/Bangkok',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(now);

      if (!formattedDate.includes('พ.ศ.')) {
        const parts = formattedDate.split(' ');
        if (parts.length > 0) {
          const year = parts.pop();
          formattedDate = `${parts.join(' ')} พ.ศ. ${year}`;
        }
      }

      const formattedTime = new Intl.DateTimeFormat('th-TH', {
        timeZone: 'Asia/Bangkok',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(now);

      dateEl.textContent = formattedDate;
      timeEl.textContent = `${formattedTime} น.`;
    } catch (e) {
      const thaiDays = ['วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์'];
      const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
      const d = now.getDate();
      const m = thaiMonths[now.getMonth()];
      const y = now.getFullYear() + 543;
      const w = thaiDays[now.getDay()];
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      dateEl.textContent = `${w}ที่ ${d} ${m} พ.ศ. ${y}`;
      timeEl.textContent = `${hh}:${mm}:${ss} น.`;
    }
  };

  updateClock();
  if (_wdsLiveClockInterval) clearInterval(_wdsLiveClockInterval);
  _wdsLiveClockInterval = setInterval(updateClock, 1000);
}
window.initTopLiveClockBar = initTopLiveClockBar;


// ========================================================
// ระบบเชื่อมโยงข้อมูลแบบ Real-Time ระหว่างหน้าบ้านและหลังบ้าน (0ms)
// ========================================================
let syncChannel = null;
try {
  if (typeof BroadcastChannel !== 'undefined') {
    syncChannel = new BroadcastChannel('wds_election_realtime');
    syncChannel.onmessage = (event) => {
      console.log('WDS Realtime Broadcast:', event.data);
      if (typeof applySiteConfig === 'function') applySiteConfig();
      if (typeof renderTimeline === 'function') renderTimeline();
      if (typeof renderDocumentsPage === 'function') renderDocumentsPage();
      if (typeof renderPositionForms === 'function') renderPositionForms();
      if (typeof renderColorMemberForms === 'function') renderColorMemberForms();
      if (typeof renderApplication === 'function') renderApplication();
      if (typeof renderTable === 'function') renderTable();
      if (typeof updateStatsDashboard === 'function') updateStatsDashboard();
    };
  }
} catch (e) {
  console.warn('BroadcastChannel error:', e);
}

function notifyRealtimeSync(type = 'config', detail = null) {
  try {
    if (syncChannel) {
      syncChannel.postMessage({ type, detail, timestamp: Date.now() });
    }
  } catch (e) { }
}
window.notifyRealtimeSync = notifyRealtimeSync;

// เปิดลิงก์หรือไฟล์ PDF ประกาศรับสมัครประจำหมวดจาก Config อย่างปลอดภัย
function openRulesSectionPdf(event, sectionKey, forceDownload = false) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
  if (typeof WDSDB === 'undefined') return false;
  const cfg = WDSDB.getConfig();
  const isCouncil = sectionKey === 'council';
  const rawUrl = isCouncil ? cfg.rulesCouncilPdfUrl : cfg.rulesColorPdfUrl;
  const safeUrl = typeof sanitizePdfHref === 'function' ? sanitizePdfHref(rawUrl) : String(rawUrl || '').trim();
  const fileData = isCouncil ? cfg.rulesCouncilPdfData : cfg.rulesColorPdfData;
  const fileName = isCouncil ? cfg.rulesCouncilPdfFileName : cfg.rulesColorPdfFileName;
  const target = safeUrl || fileData;
  if (!target) {
    showRulesPdfUnavailable();
    return false;
  }
  if (typeof openDataPdfSafely === 'function') {
    return openDataPdfSafely(event, target, fileName || `announcement_${sectionKey}.pdf`, forceDownload);
  }
  window.open(target, '_blank', 'noopener,noreferrer');
  return false;
}

function showRulesPdfUnavailable() {
  const msg = 'ผู้ดูแลระบบยังไม่ได้แนบลิงก์ไฟล์ประกาศ PDF สำหรับหมวดนี้ กรุณารออัปเดตลิงก์เอกสารเร็วๆ นี้ครับ';
  if (typeof showToast === 'function') {
    showToast(msg, 'info');
  } else {
    alert(msg);
  }
}

// ========================================================
// ส่วนแสดงผลภาพประชาสัมพันธ์ (PR Gallery & Lightbox) แท็บที่ 2
// ========================================================
let activePrGalleryItems = [];
let activePrLightboxIndex = 0;

function getResolvedPrGalleryItems(cfg) {
  const list = cfg && Array.isArray(cfg.rulesPrImages) ? cfg.rulesPrImages : [];
  const resolveSrc = typeof resolvePrImageSrc === 'function' ? resolvePrImageSrc : (s) => String(s || '').trim();
  const normBin = typeof normalizeCloudBinUrl === 'function' ? normalizeCloudBinUrl : () => '';
  const getCached = typeof getCachedPrImage === 'function' ? getCachedPrImage : () => '';

  return list
    .map(item => {
      if (!item || typeof item !== 'object') return null;
      const caption = String(item.caption || '').trim();
      const binUrl = normBin(item.cloudBinUrl || (typeof item.src === 'string' && item.src.startsWith('cloudbin:') ? item.src : ''));
      if (binUrl) {
        const cachedData = getCached(binUrl) || (typeof item.src === 'string' && item.src.startsWith('data:image/') ? item.src : '');
        return {
          src: cachedData,
          cloudBinUrl: binUrl,
          rawUrl: '',
          caption,
          isLoading: !cachedData
        };
      }
      const src = resolveSrc(item.src || item.url || '');
      if (!src) return null;
      return {
        src,
        cloudBinUrl: '',
        rawUrl: String(item.src || item.url || '').trim(),
        caption,
        group: String(item.group || '').trim(),
        groupColor: String(item.groupColor || '').trim(),
        isLoading: false
      };
    })
    .filter(Boolean);
}

function renderRulesPrGallery(cfg) {
  const topEl = document.getElementById('homePrSectionTop');
  const bottomEl = document.getElementById('homePrSectionBottom');
  if (!topEl && !bottomEl) return;

  const items = getResolvedPrGalleryItems(cfg);
  activePrGalleryItems = items;
  const pos = cfg && ['top', 'bottom', 'hidden'].includes(cfg.rulesPrPosition) ? cfg.rulesPrPosition : 'bottom';

  if (topEl) { topEl.classList.add('hidden'); topEl.innerHTML = ''; }
  if (bottomEl) { bottomEl.classList.add('hidden'); bottomEl.innerHTML = ''; }

  if (pos === 'hidden' || items.length === 0) return;

  // หากมีรูปภาพจาก Cloud Bin ที่ยังไม่ได้โหลดเข้าแคช ให้ดึงแบบขนานแล้วอัปเดตหน้าจอทันที
  if (items.some(i => i.isLoading && i.cloudBinUrl) && typeof hydratePrImagesList === 'function') {
    hydratePrImagesList(cfg.rulesPrImages).then(loaded => {
      if (loaded) {
        const latestCfg = typeof WDSDB !== 'undefined' ? WDSDB.getConfig() : cfg;
        renderRulesPrGallery(latestCfg);
        const modal = document.getElementById('rulesPrLightboxModal');
        if (modal && !modal.classList.contains('hidden')) {
          updatePrLightboxView();
        }
      }
    }).catch(() => { });
  }

  const targetEl = pos === 'top' ? topEl : bottomEl;
  if (!targetEl) return;

  const sectionTitle = (cfg && cfg.rulesPrTitle ? String(cfg.rulesPrTitle).trim() : '') || 'สื่อประชาสัมพันธ์ (PR)';

  const groupColorMap = {
    navy: { wrap: 'bg-slate-50/70 border-slate-200', badge: 'bg-[#16325c] text-white', dot: 'bg-amber-400', cardBorder: 'border-slate-200 hover:border-[#16325c]/50' },
    blue: { wrap: 'bg-blue-50/40 border-blue-200/80', badge: 'bg-blue-600 text-white', dot: 'bg-blue-200', cardBorder: 'border-blue-200 hover:border-blue-400' },
    amber: { wrap: 'bg-amber-50/40 border-amber-200/80', badge: 'bg-amber-500 text-white', dot: 'bg-amber-100', cardBorder: 'border-amber-200 hover:border-amber-400' },
    rose: { wrap: 'bg-rose-50/40 border-rose-200/80', badge: 'bg-rose-600 text-white', dot: 'bg-rose-200', cardBorder: 'border-rose-200 hover:border-rose-400' },
    orange: { wrap: 'bg-orange-50/40 border-orange-200/80', badge: 'bg-orange-500 text-white', dot: 'bg-orange-100', cardBorder: 'border-orange-200 hover:border-orange-400' },
    purple: { wrap: 'bg-purple-50/40 border-purple-200/80', badge: 'bg-purple-600 text-white', dot: 'bg-purple-200', cardBorder: 'border-purple-200 hover:border-purple-400' }
  };

  const renderCardHtml = (item, idx, showGroupPill = false) => {
    const theme = groupColorMap[item.groupColor] || groupColorMap.navy;
    const imgContent = item.isLoading
      ? `
        <div class="w-full h-44 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
          <i class="fa-solid fa-spinner fa-spin text-2xl text-[#16325c]"></i>
          <span>กำลังโหลดภาพประชาสัมพันธ์...</span>
        </div>
      `
      : `
        <img src="${escapeHTML(item.src)}"
          alt="${escapeHTML(item.caption || `${sectionTitle} ภาพที่ ${idx + 1}`)}"
          loading="lazy"
          onerror="this.classList.add('hidden'); if(this.nextElementSibling) this.nextElementSibling.classList.remove('hidden');"
          class="w-full max-h-[260px] object-contain transition duration-300 group-hover:scale-[1.02]">
        <div class="hidden p-6 text-center text-xs text-slate-500 space-y-1">
          <i class="fa-regular fa-image text-2xl text-slate-400 block"></i>
          <div>ไม่สามารถโหลดภาพนี้ได้</div>
          <div class="text-[10.5px] text-slate-400">หากเป็นลิงก์ Google Drive กรุณาตั้งค่าแชร์เป็น "ทุกคนที่มีลิงก์"</div>
        </div>
        <span class="opacity-0 group-hover:opacity-100 transition absolute bottom-2 right-2 bg-[#0f2942]/85 text-white text-[10.5px] font-semibold px-2 py-0.5 rounded-md shadow flex items-center gap-1 pointer-events-none">
          <i class="fa-solid fa-magnifying-glass-plus"></i> ขยาย
        </span>
      `;

    return `
      <div class="group border ${theme.cardBorder} rounded-xl overflow-hidden bg-white hover:shadow-md transition flex flex-col">
        ${showGroupPill && item.group ? `
          <div class="px-2.5 py-1.5 text-center text-[11px] font-bold ${theme.badge} flex items-center justify-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full ${theme.dot}"></span>
            <span class="truncate">${escapeHTML(item.group)}</span>
          </div>
        ` : ''}
        <button type="button" onclick="openPrLightbox(${idx})"
          class="relative w-full bg-slate-100/80 flex items-center justify-center overflow-hidden cursor-zoom-in focus:outline-none">
          ${imgContent}
        </button>
        ${item.caption ? `
          <div class="px-2.5 py-2 bg-white border-t border-slate-100 text-[11.5px] sm:text-xs text-slate-700 font-semibold leading-snug text-center">
            ${escapeHTML(item.caption)}
          </div>
        ` : ''}
      </div>
    `;
  };

  const hasGroups = items.some(i => i.group);
  let bodyHtml = '';

  if (hasGroups) {
    // แยกเป็น 2 หมวดใหญ่ (สภานักเรียน และ คณะสี 5 สี) โดยแต่ละแถวแสดง 4 รูปเท่ากันไม่เหลือพื้นที่ว่าง
    const councilEntries = [];
    const colorEntries = [];
    const otherEntries = [];

    items.forEach((item, idx) => {
      const g = item.group || '';
      if (g.includes('ประธานสภา') || item.groupColor === 'navy') {
        councilEntries.push({ item, idx });
      } else if (g.includes('คณะสี') || g.includes('คณะปาริชาต')) {
        colorEntries.push({ item, idx });
      } else {
        otherEntries.push({ item, idx });
      }
    });

    const sectionBlocks = [];
    if (councilEntries.length > 0) {
      sectionBlocks.push(`
        <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs sm:text-sm font-bold shadow-2xs bg-[#16325c] text-white">
              <span class="w-2 h-2 rounded-full bg-amber-400"></span>
              <span>ผู้ลงสมัครประธานสภานักเรียน (หมายเลข 1 – ${councilEntries.length})</span>
            </span>
            <span class="text-[11px] font-semibold text-slate-500">${councilEntries.length} พรรค</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            ${councilEntries.map(({ item, idx }) => renderCardHtml(item, idx, false)).join('')}
          </div>
        </div>
      `);
    }
    if (colorEntries.length > 0) {
      sectionBlocks.push(`
        <div class="rounded-xl border border-amber-200/80 bg-gradient-to-br from-amber-50/40 via-white to-blue-50/40 p-3.5 sm:p-4 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs sm:text-sm font-bold shadow-2xs bg-amber-600 text-white">
              <i class="fa-solid fa-flag text-amber-100"></i>
              <span>ผู้ลงสมัครประธานคณะสี (ครบทั้ง 5 คณะสี)</span>
            </span>
            <span class="text-[11px] font-semibold text-slate-500">${colorEntries.length} ทีม</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            ${colorEntries.map(({ item, idx }) => renderCardHtml(item, idx, true)).join('')}
          </div>
        </div>
      `);
    }
    if (otherEntries.length > 0) {
      sectionBlocks.push(`
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          ${otherEntries.map(({ item, idx }) => renderCardHtml(item, idx, true)).join('')}
        </div>
      `);
    }
    bodyHtml = `<div class="space-y-4">${sectionBlocks.join('')}</div>`;
  } else {
    bodyHtml = `<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">${items.map((item, idx) => renderCardHtml(item, idx, false)).join('')}</div>`;
  }

  targetEl.innerHTML = `
    <div class="border border-slate-300 rounded-xl p-4 sm:p-6 md:p-7 bg-white space-y-4 shadow-xs">
      <h3 class="font-bold text-sm sm:text-base md:text-lg lg:text-xl text-[#16325c] border-b border-slate-200 pb-2.5 sm:pb-3 flex items-center justify-between gap-2 flex-wrap">
        <span class="flex items-center">
          <i class="fa-solid fa-bullhorn text-amber-600 mr-2"></i>
          <span>${escapeHTML(sectionTitle)}</span>
        </span>
        <span class="text-[11px] sm:text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full">
          ${items.length} ภาพ • คลิกที่ภาพเพื่อขยายใหญ่
        </span>
      </h3>
      ${bodyHtml}
    </div>
  `;
  targetEl.classList.remove('hidden');
}

function updatePrLightboxView() {
  const item = activePrGalleryItems[activePrLightboxIndex];
  if (!item) return;
  const img = document.getElementById('rulesPrLightboxImg');
  const counter = document.getElementById('rulesPrLightboxCounter');
  const caption = document.getElementById('rulesPrLightboxCaption');
  const prevBtn = document.getElementById('rulesPrLightboxPrevBtn');
  const nextBtn = document.getElementById('rulesPrLightboxNextBtn');
  const mobileNav = document.getElementById('rulesPrLightboxMobileNav');

  if (img) {
    img.src = item.src;
    img.alt = item.caption || `ภาพประชาสัมพันธ์ ${activePrLightboxIndex + 1}`;
  }
  if (counter) {
    counter.textContent = `${activePrLightboxIndex + 1} / ${activePrGalleryItems.length}`;
  }
  if (caption) {
    caption.textContent = item.caption;
    caption.classList.toggle('hidden', !item.caption);
  }
  const hasMany = activePrGalleryItems.length > 1;
  if (prevBtn) prevBtn.style.display = hasMany ? '' : 'none';
  if (nextBtn) nextBtn.style.display = hasMany ? '' : 'none';
  if (mobileNav) mobileNav.classList.toggle('hidden', !hasMany);
}

function openPrLightbox(idx) {
  if (!activePrGalleryItems.length) return;
  const modal = document.getElementById('rulesPrLightboxModal');
  if (!modal) return;
  activePrLightboxIndex = Math.max(0, Math.min(idx, activePrGalleryItems.length - 1));
  updatePrLightboxView();
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closePrLightbox() {
  const modal = document.getElementById('rulesPrLightboxModal');
  if (!modal) return;
  modal.classList.add('hidden');
  document.body.style.overflow = '';
}

function stepPrLightbox(delta) {
  if (activePrGalleryItems.length <= 1) return;
  activePrLightboxIndex = (activePrLightboxIndex + delta + activePrGalleryItems.length) % activePrGalleryItems.length;
  updatePrLightboxView();
}

function openPrLightboxOriginal() {
  const item = activePrGalleryItems[activePrLightboxIndex];
  if (!item) return;
  const openUrl = item.rawUrl && !item.rawUrl.startsWith('data:') ? item.rawUrl : item.src;
  if (typeof openDataPdfSafely === 'function') {
    openDataPdfSafely(null, openUrl, `pr-poster-${activePrLightboxIndex + 1}.jpg`);
  } else {
    window.open(openUrl, '_blank', 'noopener,noreferrer');
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    const modal = document.getElementById('rulesPrLightboxModal');
    if (!modal || modal.classList.contains('hidden')) return;
    if (e.key === 'Escape') closePrLightbox();
    else if (e.key === 'ArrowLeft') stepPrLightbox(-1);
    else if (e.key === 'ArrowRight') stepPrLightbox(1);
  });
}

// ดักจับการเปลี่ยนแปลง Storage จากหน้าต่าง/แท็บอื่น
window.addEventListener('storage', (e) => {
  if (typeof STORAGE_KEYS !== 'undefined' &&
    (e.key === STORAGE_KEYS.CONFIG || e.key === STORAGE_KEYS.COUNCIL || e.key === STORAGE_KEYS.COLOR)) {
    if (typeof applySiteConfig === 'function') applySiteConfig();
    if (typeof renderTimeline === 'function') renderTimeline();
    if (typeof renderDocumentsPage === 'function') renderDocumentsPage();
    if (typeof renderTable === 'function') renderTable();
    if (typeof updateStatsDashboard === 'function') updateStatsDashboard();
  }
});
