// script.js
// Expects CSV at: data/ccf203ad-862d-4522-8e9c-ab50de579ce7.csv
// Uses Plotly to draw a bar chart and highlights selected school.
// Author: ChatGPT (helper template) — adapt as needed.

// CONFIG
const CSV_PATH = 'va_grad_rates.csv';
const COUNTY_COL = 'Division Name';
const SCHOOL_COL = 'School Name';
const RATE_COL = 'Graduation Rate';

const countySelect = document.getElementById('countySelect');
const schoolSelect = document.getElementById('schoolSelect');
const schoolInfo = document.getElementById('schoolInfo');
const chartDiv = document.getElementById('chart');

let rawData = []; // array of row objects
let counties = []; // unique counties

// utility: parse CSV text into array of objects (simple CSV parser - handles commas inside quotes)
function parseCSV(text){
  const lines = text.split(/\r?\n/).filter(Boolean);
  if(lines.length === 0) return [];
  // basic CSV parsing with header; handles quoted fields
  const header = [];
  let i = 0;
  // parse header using regex
  header.push(...lines[0].match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g).map(h => h.replace(/^"|"$/g, '').trim()));
  const rows = [];
  for(i = 1; i < lines.length; i++){
    const line = lines[i];
    const values = [];
    // regex to match fields including quoted with commas
    const re = /("(?:[^"]|"")*"|[^,]*)(?:,|$)/g;
    let m;
    while((m = re.exec(line)) !== null){
      let v = m[1];
      v = v.replace(/^"|"$/g, '').replace(/""/g, '"');
      values.push(v);
      if(re.lastIndex >= line.length) break;
    }
    if(values.length === header.length){
      const obj = {};
      header.forEach((h, idx) => obj[h] = values[idx]);
      rows.push(obj);
    } else {
      // skip malformed row
    }
  }
  return rows;
}

// parse graduation rate string like "91.67%" or "<" or ""
function parseRate(rateStr){
  if(!rateStr) return {value: null, raw: rateStr};
  rateStr = String(rateStr).trim();
  if(rateStr === '<' || rateStr === '< ' || rateStr === '<  ' ) {
    return {value: 0, raw: '<'};
  }
  // maybe like "< 10%" — preserve symbol
  if(rateStr.startsWith('<')){
    // try to extract number
    const num = parseFloat(rateStr.replace(/[^0-9.]/g,''));
    return {value: isNaN(num) ? 0 : num, raw: rateStr};
  }
  const num = parseFloat(rateStr.replace('%','').replace(/[^0-9.]/g,''));
  return {value: isNaN(num) ? null : num, raw: rateStr};
}

function populateCountyDropdown(countyList){
  countySelect.innerHTML = '<option value="">-- Select a county --</option>';
  countyList.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    countySelect.appendChild(opt);
  });
}

function populateSchoolDropdown(schools){
  schoolSelect.innerHTML = '<option value="">-- Select a high school --</option>';
  schools.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = s;
    schoolSelect.appendChild(opt);
  });
  schoolSelect.disabled = false;
}

// draws/updates the Plotly bar chart for a set of school objects
function drawCountyChart(schoolRows, highlightSchoolName = null){
  // Prepare arrays
  const names = schoolRows.map(r => r[SCHOOL_COL]);
  const ratesParsed = schoolRows.map(r => parseRate(r[RATE_COL] || r['Graduation Rate']));
  const values = ratesParsed.map(p => p.value === null ? 0 : p.value);
  const hoverTexts = ratesParsed.map((p, i) => {
    const raw = (schoolRows[i][RATE_COL] || schoolRows[i]['Graduation Rate'] || '').toString();
    return `${names[i]}<br>Graduation rate: ${raw || 'N/A'}`;
  });

  // color mapping: highlight selected school
  const colors = values.map((v, i) => {
    const name = names[i];
    if(highlightSchoolName && name === highlightSchoolName){
      return 'rgba(255,59,48,1)'; // strong red
    }
    return 'rgba(255,106,0,0.85)'; // orange bars
  });

  const trace = {
    x: values,
    y: names,
    text: hoverTexts,
    type: 'bar',
    orientation: 'h',
    marker: {
      color: colors,
      line: { width: 0 }
    },
    hoverinfo: 'text'
  };

  const layout = {
    margin: {l: 220, r:24, t:24, b:48},
    xaxis: {
      title: 'Graduation rate (%)',
      range: [0, Math.min(100, Math.max(10, Math.ceil(Math.max(...values) / 5) * 5 + 5))],
      tickformat: ',.0f'
    },
    yaxis: {
      automargin: true,
      tickfont: {size:13}
    },
    plot_bgcolor: 'rgba(0,0,0,0)',
    paper_bgcolor: 'rgba(255,250,248,0)',
    font: {family: 'Roboto, Arial', color: '#2d2d2d'}
  };

  Plotly.react(chartDiv, [trace], layout, {displayModeBar: false, responsive:true});
}

// When a county is chosen: filter, sort (descending rate), update chart and school dropdown
function onCountyChange(){
  const county = countySelect.value;
  schoolInfo.textContent = '';
  schoolSelect.disabled = true;
  schoolSelect.innerHTML = '<option>Loading...</option>';
  if(!county){
    // clear chart
    Plotly.purge(chartDiv);
    schoolSelect.innerHTML = '<option value="">Choose a county first</option>';
    schoolSelect.disabled = true;
    return;
  }
  const rows = rawData.filter(r => (r[COUNTY_COL]||'').trim() === county);
  // create array with parsed rates and keep raw
  const enriched = rows.map(r => {
    const pr = parseRate(r[RATE_COL] || r['Graduation Rate']);
    return {...r, _rateVal: pr.value, _rateRaw: pr.raw};
  });
  // sort by rate descending (treat null as -1)
  enriched.sort((a,b) => (b._rateVal ?? -1) - (a._rateVal ?? -1));
  // draw chart
  drawCountyChart(enriched);

  // populate school dropdown with school names (in same order as sorted)
  const schoolNames = enriched.map(r => r[SCHOOL_COL]);
  populateSchoolDropdown(schoolNames);

  // attach chart click handler to set school selection when a bar is clicked
  chartDiv.on('plotly_click', function(data){
    if(data.points && data.points.length){
      const point = data.points[0];
      const clickedSchool = point.y;
      // set dropdown
      schoolSelect.value = clickedSchool;
      showSchoolInfo(clickedSchool, enriched);
      // redraw to highlight
      drawCountyChart(enriched, clickedSchool);
    }
  });
}

// When a school selected: show text info and highlight bar
function showSchoolInfo(schoolName, countyRows = null){
  const county = countySelect.value;
  let rows = countyRows;
  if(!rows) rows = rawData.filter(r => (r[COUNTY_COL]||'').trim() === county)
    .map(r => ({...r, _rateVal: parseRate(r[RATE_COL]||r['Graduation Rate']).value, _rateRaw: parseRate(r[RATE_COL]||r['Graduation Rate']).raw}));
  const found = rows.find(r => r[SCHOOL_COL] === schoolName);
  if(!found){
    schoolInfo.innerHTML = `<span style="color:var(--muted)">School data not found.</span>`;
    drawCountyChart(rows);
    return;
  }
  const raw = found._rateRaw ?? (found[RATE_COL] || found['Graduation Rate'] || 'N/A');
  schoolInfo.innerHTML = `🎓 <strong>${found[SCHOOL_COL]}</strong> — <strong>${raw}</strong> graduation rate`;
  // redraw with highlight
  drawCountyChart(rows, schoolName);
}

// load CSV and initialize dropdowns
async function init(){
  try{
    const res = await fetch(CSV_PATH);
    if(!res.ok) throw new Error('Could not fetch CSV; check path: ' + CSV_PATH);
    const text = await res.text();
    rawData = parseCSV(text);

    // normalize columns: ensure keys available
    // Keep only rows where level is 'School' optionally for filtering (some files include district rows)
    rawData = rawData.filter(r => {
      const lvl = (r['Level'] || r['level'] || '').toString().toLowerCase();
      // include rows that are schools OR where a school name exists
      return lvl === 'school' || (r[SCHOOL_COL] && r[SCHOOL_COL].trim().length > 0);
    });

    // gather counties
    const cSet = new Set();
    rawData.forEach(r => {
      const c = (r[COUNTY_COL] || '').trim();
      if(c) cSet.add(c);
    });
    counties = Array.from(cSet).sort((a,b) => a.localeCompare(b));
    populateCountyDropdown(counties);

    countySelect.addEventListener('change', onCountyChange);
    schoolSelect.addEventListener('change', () => {
      const selected = schoolSelect.value;
      if(!selected) {
        schoolInfo.textContent = '';
        // redraw without highlight
        const county = countySelect.value;
        const rows = rawData.filter(r => (r[COUNTY_COL]||'').trim() === county).map(r => ({...r, _rateVal: parseRate(r[RATE_COL]||r['Graduation Rate']).value, _rateRaw: parseRate(r[RATE_COL]||r['Graduation Rate']).raw}));
        drawCountyChart(rows);
        return;
      }
      showSchoolInfo(selected);
    });

    // optional: preselect first county for immediate visual
    if(counties.length > 0){
      countySelect.value = counties[0];
      onCountyChange();
    }

  } catch(err){
    console.error(err);
    countySelect.innerHTML = '<option value="">Error loading data</option>';
    chartDiv.innerHTML = '<p style="padding:18px;color:#b33">Failed to load CSV. Open console for details.</p>';
  }
}

// start
init();
