// =================== GLOBAL STATE ===================
let calcResults = null;
let highPrecision = false;
let currentApp = 'joint';
let binomialResults = null;
let geometricResults = null;
let bernoulliResults = null;
let poissonResults = null;

if (typeof window !== 'undefined' && window.__STAT_SOLVER_TEST_MODE__) {
    window.__STAT_SOLVER_INTERNALS__ = Object.freeze({
        getJointResults: () => calcResults
    });
}

// =================== ROUTING CONFIGURATION ===================
// Map "Internal App ID" -> "Public URL Path"
const APP_ROUTES = {
    'joint': 'joint-distribution',      // Updated Root
    'binomial': 'binomial-distribution',
    'geometric': 'geometric-distribution',
    'bernoulli': 'bernoulli-distribution',
    'poisson': 'poisson-distribution'
};

// Helper: Find App ID from URL (Reverse Lookup)
function getAppFromPath(path) {
    // Remove leading chars (e.g., "#/binomial-distribution" -> "binomial-distribution")
    const cleanPath = path.replace(/^#\/?/, '').replace(/^\//, '');

    // Find which key matches this value
    return Object.keys(APP_ROUTES).find(key => APP_ROUTES[key] === cleanPath) || 'joint';
}

// =================== UTILITY FUNCTIONS ===================
function formatNum(number, digits = 4) {
    if (number === null || number === undefined || !Number.isFinite(number)) {
        return 'Undefined';
    }
    if (highPrecision) {
        // User requested 10 digits instead of raw infinity
        return Number(number.toFixed(10));
    }
    // Standard view: clean rounding (usually 4)
    return Number(number.toFixed(digits));
}

// DOM utility functions - use classes instead of inline styles
function showElement(element) {
    if (typeof element === 'string') {
        element = document.getElementById(element);
    }
    if (element) {
        element.classList.remove('hidden');
    }
}

function hideElement(element) {
    if (typeof element === 'string') {
        element = document.getElementById(element);
    }
    if (element) {
        element.classList.add('hidden');
    }
}

function factorial(n) {
    if (n === 0 || n === 1) return 1;
    let result = 1;
    for (let i = 2; i <= n; i++) {
        result *= i;
    }
    return result;
}

function nCr(n, r) {
    if (r > n || r < 0) return 0;
    if (r === 0 || r === n) return 1;
    // Use formula: nCr = n! / (r! * (n-r)!)
    // Optimize to avoid large factorials: nCr = (n * (n-1) * ... * (n-r+1)) / r!
    let result = 1;
    for (let i = 0; i < r; i++) {
        result *= (n - i);
        result /= (i + 1);
    }
    return result;
}

// Log-space combination: log(C(n,r)) using log-sum to avoid overflow for large n
function logNcr(n, r) {
    if (r > n || r < 0) return -Infinity;
    if (r === 0 || r === n) return 0;
    r = Math.min(r, n - r); // symmetry: C(n,r) == C(n,n-r)
    let logResult = 0;
    for (let i = 0; i < r; i++) {
        logResult += Math.log(n - i) - Math.log(i + 1);
    }
    return logResult;
}

// Binomial PMF using log-space to support large n without overflow
function binomialPMF(n, k, p) {
    if (p === 0) return k === 0 ? 1 : 0;
    if (p === 1) return k === n ? 1 : 0;
    const logProb = logNcr(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p);
    return Math.exp(logProb);
}

function parseInput(value) {
    if (!value || value.toString().trim() === '') return 0; // Handle empty

    const cleanValue = value.toString().trim();
    const numberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
    const parseFiniteNumber = rawValue => {
        const normalizedValue = rawValue.trim();
        if (!numberPattern.test(normalizedValue)) return NaN;
        const parsedValue = Number(normalizedValue);
        return Number.isFinite(parsedValue) ? parsedValue : NaN;
    };

    // Check for Fraction (contains '/')
    if (cleanValue.includes('/')) {
        const parts = cleanValue.split('/');
        if (parts.length !== 2) return NaN; // Invalid fraction format (e.g., "1//6")

        const num = parseFiniteNumber(parts[0]);
        const den = parseFiniteNumber(parts[1]);

        if (!Number.isFinite(num) || !Number.isFinite(den)) return NaN; // Invalid numbers
        if (den === 0) return NaN; // Division by zero is invalid

        const result = num / den;
        return Number.isFinite(result) ? result : NaN;
    }

    // Standard Decimal
    return parseFiniteNumber(cleanValue);
}

// =================== ERROR HANDLING ===================
function showError(message, highlightInputs = []) {
    // Find all error containers and show the one in a visible parent
    const errorContainers = document.querySelectorAll('#error-container, .error-container');
    let visibleContainer = null;
    let visibleMessage = null;

    errorContainers.forEach(container => {
        // Check if this container is in a visible (not hidden) section
        const parent = container.closest('.calculator-body, #input-screen, [id^="app-"]');
        if (parent && !parent.classList.contains('hidden')) {
            visibleContainer = container;
            visibleMessage = container.querySelector('#error-message, .error-message, span');
        }
    });

    // Fallback to first container if no visible one found
    if (!visibleContainer) {
        visibleContainer = document.getElementById('error-container');
        visibleMessage = document.getElementById('error-message');
    }

    if (visibleContainer && visibleMessage) {
        visibleMessage.textContent = message;
        showElement(visibleContainer);
    }

    // Highlight problematic inputs
    highlightInputs.forEach(input => {
        if (input) input.classList.add('input-error');
    });

    // Auto-hide after 5 seconds
    setTimeout(() => {
        hideError();
    }, 5000);
}

function hideError() {
    // Hide all error containers
    const errorContainers = document.querySelectorAll('#error-container, .error-container');
    errorContainers.forEach(container => {
        hideElement(container);
    });

    // Remove all error highlights
    document.querySelectorAll('.input-error').forEach(input => {
        input.classList.remove('input-error');
    });
}

// =================== HISTORY SYSTEM ===================
function saveToHistory(data) {
    let history = loadHistory();

    // Create new entry with normalized values
    const entry = {
        timestamp: new Date().toISOString(),
        dimensions: { rows: data.rows, cols: data.cols },
        xValues: data.xValues.map(v => formatNum(v, 4)),
        yValues: data.yValues.map(v => formatNum(v, 4)),
        jointDist: data.jointDist.map(row => row.map(v => formatNum(v, 4))),
        covariance: formatNum(data.covariance, 4),
        correlation: data.correlation === null ? null : formatNum(data.correlation, 4)
    };

    const newEntryString = JSON.stringify(entry);

    // Remove any existing entry that exactly matches the new one
    history = history.filter(item => JSON.stringify(item) !== newEntryString);

    // Add new entry to the beginning
    history.unshift(entry);

    // Keep only last 5
    history = history.slice(0, 5);

    localStorage.setItem('calcHistory', JSON.stringify(history));
    console.log('Saved new calculation to history');
}

function isValidHistoryEntry(entry) {
    if (!entry || typeof entry !== 'object' || !entry.dimensions) return false;

    const { rows, cols } = entry.dimensions;
    if (!Number.isInteger(rows) || rows < 2 || rows > 10 ||
        !Number.isInteger(cols) || cols < 2 || cols > 10) return false;

    const isFiniteArray = (values, expectedLength) =>
        Array.isArray(values) && values.length === expectedLength && values.every(Number.isFinite);

    return !Number.isNaN(Date.parse(entry.timestamp)) &&
        isFiniteArray(entry.xValues, rows) &&
        isFiniteArray(entry.yValues, cols) &&
        Array.isArray(entry.jointDist) &&
        entry.jointDist.length === rows &&
        entry.jointDist.every(row => isFiniteArray(row, cols)) &&
        Number.isFinite(entry.covariance) &&
        (entry.correlation === null || Number.isFinite(entry.correlation));
}

function loadHistory() {
    try {
        const history = JSON.parse(localStorage.getItem('calcHistory') || '[]');
        return Array.isArray(history) ? history.filter(isValidHistoryEntry).slice(0, 5) : [];
    } catch (e) {
        console.error("Failed to load history:", e);
        return [];
    }
}

function showHistoryModal() {
    const modal = document.getElementById('history-modal-overlay');
    const content = document.getElementById('history-content');
    const history = loadHistory();

    if (history.length === 0) {
        content.textContent = 'No calculations saved yet.';
    } else {
        const list = document.createElement('ul');
        list.className = 'history-list';

        history.forEach((entry, index) => {
            const date = new Date(entry.timestamp);
            const timeString = date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
            const dateString = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

            const item = document.createElement('li');
            item.className = 'history-item';
            item.addEventListener('click', () => restoreFromHistory(index));

            const timestamp = document.createElement('div');
            timestamp.className = 'history-timestamp';
            timestamp.textContent = `${dateString} at ${timeString}`;

            const summary = document.createElement('div');
            summary.className = 'history-summary';
            summary.textContent = `${entry.dimensions.rows}×${entry.dimensions.cols} Matrix (Cov: ${formatNum(entry.covariance)})`;

            item.append(timestamp, summary);
            list.appendChild(item);
        });

        content.replaceChildren(list);
    }

    showElement(modal);
}

function closeHistoryModal() {
    hideElement('history-modal-overlay');
}

function clearHistory() {
    localStorage.removeItem('calcHistory');
    const content = document.getElementById('history-content');
    content.textContent = 'History cleared.';
    console.log('History cleared');
}

function restoreFromHistory(index) {
    const history = loadHistory();
    const entry = history[index];
    if (!entry) {
        showError('That saved calculation is no longer available.');
        return;
    }

    // Set dimensions
    document.getElementById('rows-input').value = entry.dimensions.rows;
    document.getElementById('cols-input').value = entry.dimensions.cols;

    // Regenerate grid
    generateGrid();

    // Populate X values
    entry.xValues.forEach((val, i) => {
        const input = document.querySelector(`input.header-input[data-x-index="${i}"]`);
        if (input) input.value = val;
    });

    // Populate Y values
    entry.yValues.forEach((val, i) => {
        const input = document.querySelector(`input.header-input[data-y-index="${i}"]`);
        if (input) input.value = val;
    });

    // Populate probabilities
    for (let r = 0; r < entry.dimensions.rows; r++) {
        for (let c = 0; c < entry.dimensions.cols; c++) {
            const input = document.querySelector(`input.prob-input[data-row="${r}"][data-col="${c}"]`);
            if (input) input.value = entry.jointDist[r][c];
        }
    }

    // Update sum indicator
    updateProbabilitySum();

    closeHistoryModal();

    // Automatically calculate results but don't save to history (to prevent duplication)
    calculateResults(false, false);
}

// =================== REAL-TIME PROBABILITY SUM VALIDATION ===================
function updateProbabilitySum() {
    const probInputs = document.querySelectorAll('.prob-input');
    let sum = 0;
    let hasInvalid = false;

    probInputs.forEach(input => {
        const val = parseInput(input.value);
        // Treat empty/NaN as 0 for sum but mark invalid if not empty and NaN
        if (input.value.trim() !== '' && !Number.isFinite(val)) {
            hasInvalid = true;
        } else if (val < 0) {
            hasInvalid = true;
        }
        sum += Number.isFinite(val) ? val : 0;
    });

    const indicator = document.getElementById('prob-sum-indicator');
    const textEl = document.getElementById('prob-sum-text');
    const calculateBtn = document.getElementById('calculate-btn');

    const isValid = Math.abs(sum - 1.0) < 0.0001 && !hasInvalid;

    if (isValid) {
        indicator.className = 'prob-sum-indicator valid';
        textEl.innerHTML = `Total Probability: <strong>1.0</strong> <span style="color:#2ecc71">✓</span>`;
        calculateBtn.disabled = false;
    } else {
        indicator.className = 'prob-sum-indicator invalid';
        textEl.innerHTML = `Total Probability: <strong>${formatNum(sum, 4)}</strong> (Must be 1.0)`;
        calculateBtn.disabled = true;
    }
}

// =================== DYNAMIC GRID GENERATION ===================
function generateGrid() {
    const numRows = parseInput(document.getElementById('rows-input').value);
    const numCols = parseInput(document.getElementById('cols-input').value);

    // Validation
    if (!Number.isInteger(numRows) || !Number.isInteger(numCols)
        || numRows < 2 || numRows > 10 || numCols < 2 || numCols > 10) {
        showError('Please enter valid dimensions (2-10 for both)');
        return;
    }

    const gridContainer = document.getElementById('grid-container');
    gridContainer.innerHTML = ''; // Clear existing grid

    // Clear any previous results
    calcResults = null;
    hideWarning();
    hideError();

    // Create header row: Empty corner + Y value inputs
    const headerRow = document.createElement('div');
    headerRow.className = 'grid-row header-row';

    const cornerCell = document.createElement('div');
    cornerCell.className = 'grid-cell empty';
    headerRow.appendChild(cornerCell);

    for (let c = 0; c < numCols; c++) {
        const yInput = document.createElement('input');
        yInput.type = 'number';
        yInput.className = 'grid-input header-input';
        yInput.placeholder = `Y${c + 1}`;
        yInput.dataset.yIndex = c;
        headerRow.appendChild(yInput);
    }

    gridContainer.appendChild(headerRow);

    // Create data rows: X value input + probability inputs
    for (let r = 0; r < numRows; r++) {
        const dataRow = document.createElement('div');
        dataRow.className = 'grid-row';

        // X value input
        const xInput = document.createElement('input');
        xInput.type = 'number';
        xInput.className = 'grid-input header-input';
        xInput.placeholder = `X${r + 1}`;
        xInput.dataset.xIndex = r;
        dataRow.appendChild(xInput);

        // Probability inputs
        for (let c = 0; c < numCols; c++) {
            const probInput = document.createElement('input');
            probInput.type = 'text';
            probInput.className = 'grid-input prob-input';
            probInput.placeholder = '0.0 or 1/6';
            probInput.dataset.row = r;
            probInput.dataset.col = c;

            // Add real-time validation listener
            probInput.addEventListener('input', updateProbabilitySum);

            dataRow.appendChild(probInput);
        }

        gridContainer.appendChild(dataRow);
    }

    // Initialize sum indicator
    updateProbabilitySum();

    // Reset Joint Guide to State 1->2 transition
    if (typeof resetJointGuideState === 'function') {
        resetJointGuideState();
    }
}

// =================== VALIDATION ===================
function validateProbabilities(jointDist) {
    const errors = [];
    let totalProb = 0;

    // Check for negative probabilities and calculate sum
    for (let r = 0; r < jointDist.length; r++) {
        for (let c = 0; c < jointDist[r].length; c++) {
            const prob = jointDist[r][c];
            if (!Number.isFinite(prob)) {
                errors.push('Probabilities must be finite numbers.');
                continue;
            }
            if (prob < 0) {
                errors.push('Probabilities cannot be negative.');
                break;
            }
            if (prob > 1) {
                errors.push('Individual probabilities cannot exceed 1.');
                break;
            }
            totalProb += prob;
        }
    }

    // Check if probabilities sum to 1
    if (Math.abs(totalProb - 1.0) > 0.0001) {
        errors.push(`Total probability is ${formatNum(totalProb, 4)}. It must sum to exactly 1.0.`);
    }

    if (errors.length > 0) {
        showWarning('❌ Calculation Blocked: ' + errors.join(' '));
        return false;
    }

    return true;
}

function showWarning(message) {
    let warningBanner = document.getElementById('warning-banner');
    if (!warningBanner) {
        warningBanner = document.createElement('div');
        warningBanner.id = 'warning-banner';
        warningBanner.className = 'warning-banner';
        const inputScreen = document.getElementById('input-screen');
        inputScreen.insertBefore(warningBanner, inputScreen.firstChild);
    }
    warningBanner.textContent = '⚠️ Warning: ' + message;
    showElement(warningBanner);
}

function hideWarning() {
    const warningBanner = document.getElementById('warning-banner');
    if (warningBanner) {
        hideElement(warningBanner);
    }
}

// =================== MATH ENGINE ===================
function calculateResults(silent = false, saveToHistoryFlag = true) {
    hideWarning();
    hideError();

    // Get dimensions
    const numRows = parseInput(document.getElementById('rows-input').value);
    const numCols = parseInput(document.getElementById('cols-input').value);

    if (!Number.isInteger(numRows) || !Number.isInteger(numCols)
        || numRows < 2 || numRows > 10 || numCols < 2 || numCols > 10) {
        showError('Please generate a valid grid with dimensions from 2 to 10.');
        return;
    }

    // ===== STRICT INPUT VALIDATION =====
    const invalidInputs = [];

    // Extract X values from header inputs with validation
    const xInputs = document.querySelectorAll('input.header-input[data-x-index]');
    const xValues = [];

    for (let input of xInputs) {
        const val = input.value.trim();

        // Check if empty
        if (val === '') {
            invalidInputs.push(input);
            showError('Please fill in all X values.', invalidInputs);
            return;
        }

        // Check if numeric
        const numVal = parseInput(val);
        if (!Number.isFinite(numVal)) {
            invalidInputs.push(input);
            showError('X values must be numbers only.', invalidInputs);
            return;
        }

        xValues.push(numVal);
    }

    // Extract Y values from header inputs with validation
    const yInputs = document.querySelectorAll('input.header-input[data-y-index]');
    const yValues = [];

    for (let input of yInputs) {
        const val = input.value.trim();

        // Check if empty
        if (val === '') {
            invalidInputs.push(input);
            showError('Please fill in all Y values.', invalidInputs);
            return;
        }

        // Check if numeric
        const numVal = parseInput(val);
        if (!Number.isFinite(numVal)) {
            invalidInputs.push(input);
            showError('Y values must be numbers only.', invalidInputs);
            return;
        }

        yValues.push(numVal);
    }

    // Extract probability matrix with validation
    const jointDist = [];
    let maxProb = -1;

    for (let r = 0; r < numRows; r++) {
        jointDist[r] = [];
        for (let c = 0; c < numCols; c++) {
            const input = document.querySelector(`input.prob-input[data-row="${r}"][data-col="${c}"]`);

            if (!input) {
                showError('You cannot input an empty matrix. Please generate the grid first.');
                return;
            }

            const val = input.value.trim();

            // Check if empty
            if (val === '') {
                invalidInputs.push(input);
                showError('Please fill in all probability boxes.', invalidInputs);
                return;
            }

            // Check if numeric
            const prob = parseInput(val);
            if (!Number.isFinite(prob)) {
                invalidInputs.push(input);
                showError('Probabilities must be numbers only.', invalidInputs);
                return;
            }

            // Check if non-negative
            if (prob < 0) {
                invalidInputs.push(input);
                showError('Probabilities cannot be negative.', invalidInputs);
                return;
            }

            jointDist[r][c] = prob;
            if (prob > maxProb) maxProb = prob;
        }
    }

    // Validate probabilities (Stop if invalid)
    if (!validateProbabilities(jointDist)) {
        return;
    }

    // Identify Mode(s)
    const modeCoordsList = [];
    for (let r = 0; r < numRows; r++) {
        for (let c = 0; c < numCols; c++) {
            if (jointDist[r][c] === maxProb && maxProb > 0) {
                modeCoordsList.push({ r, c });
            }
        }
    }

    // Initialize results object
    const results = {
        xValues: xValues,
        yValues: yValues,
        jointDist: jointDist,
        maxProb: maxProb,
        modeCoordsList: modeCoordsList,
        marginalX: [],
        marginalY: [],
        expectationX: 0,
        expectationY: 0,
        expectationXSq: 0,
        expectationYSq: 0,
        varianceX: 0,
        varianceY: 0,
        stdDevX: 0,
        stdDevY: 0,
        expectationXY: 0,
        covariance: 0,
        correlation: null,
        sumDistribution: {},
        isIndependent: true,
        dependencyReasons: [],
        explanations: {} // NEW: Structured data for Click-to-Explain
    };

    let covarianceSum = 0;

    // Arrays to store summation terms for later display
    const termsExpX = [];
    const termsExpY = [];
    const termsExpXSq = [];
    const termsExpYSq = [];
    const termsCov = [];
    const termsExpXSqDetailed = []; // For showing full E[X²] calculation
    const termsExpYSqDetailed = []; // For showing full E[Y²] calculation
    const termsCovDetailed = []; // For showing full E[XY] calculation

    const marginalXSteps = []; // Stores string "p1 + p2 + ..." for each row
    const marginalYSteps = []; // Stores string "p1 + p2 + ..." for each col
    const marginalXDetailed = []; // Stores detailed with Y coordinates
    const marginalYDetailed = []; // Stores detailed with X coordinates
    const marginalXCoords = []; // Stores just coordinates for cleaner display
    const marginalYCoords = []; // Stores just coordinates for cleaner display

    // Store pairs for expectations
    const expXPairs = [];
    const expYPairs = [];

    // Store sum distribution details (which cells contribute to each Z)
    const sumDistributionDetails = {};

    // --- PROCESS ROWS (X STATISTICS) ---
    for (let r = 0; r < numRows; r++) {
        let rowProbSum = 0;
        const currentXVal = xValues[r];
        const rowTerms = [];
        const rowTermsDetailed = [];
        const rowCoords = [];

        for (let c = 0; c < numCols; c++) {
            const currentYVal = yValues[c];
            const currentProb = jointDist[r][c];

            rowProbSum += currentProb;
            if (currentProb > 0) {
                rowTerms.push(formatNum(currentProb));
                rowTermsDetailed.push(`P(${currentXVal}, ${currentYVal}) = ${formatNum(currentProb)}`);
                rowCoords.push(`P(${currentXVal}, ${currentYVal})`);
            }

            // Calculate E[XY]
            const termXY = currentXVal * currentYVal * currentProb;
            covarianceSum += termXY;
            if (currentProb > 0) {
                termsCov.push(`(${currentXVal} · ${currentYVal} · ${currentProb})`);
                termsCovDetailed.push(`(${currentXVal} · ${currentYVal} · ${formatNum(currentProb)})`);
            }

            // Calculate Distribution of Sum (Z = X + Y)
            const sumVal = formatNum(currentXVal + currentYVal, 4);

            if (!results.sumDistribution[sumVal]) {
                results.sumDistribution[sumVal] = 0;
                sumDistributionDetails[sumVal] = [];
            }
            results.sumDistribution[sumVal] += currentProb;
            if (currentProb > 0) {
                sumDistributionDetails[sumVal].push({
                    x: currentXVal,
                    y: currentYVal,
                    prob: currentProb
                });
            }
        }

        // Marginal Stats for X
        results.marginalX.push(rowProbSum);
        marginalXSteps.push(rowTerms.length > 0 ? rowTerms.join(' + ') : '0');
        marginalXDetailed.push(rowTermsDetailed.length > 0 ? rowTermsDetailed.join(' + ') : '0');
        marginalXCoords.push(rowCoords.length > 0 ? rowCoords.join(' + ') : '0');

        results.expectationX += (rowProbSum * currentXVal);
        termsExpX.push(`(${currentXVal} · ${formatNum(rowProbSum)})`);
        expXPairs.push({ value: currentXVal, prob: formatNum(rowProbSum) });

        results.expectationXSq += (rowProbSum * (currentXVal ** 2));
        termsExpXSq.push(`(${currentXVal}^2 · ${formatNum(rowProbSum)})`);
        if (rowProbSum > 0) {
            termsExpXSqDetailed.push(`(${currentXVal}^2 · ${formatNum(rowProbSum)})`);
        }
    }

    // --- PROCESS COLUMNS (Y STATISTICS) ---
    for (let c = 0; c < numCols; c++) {
        let colProbSum = 0;
        const currentYVal = yValues[c];
        const colTerms = [];
        const colTermsDetailed = [];
        const colCoords = [];

        for (let r = 0; r < numRows; r++) {
            const prob = jointDist[r][c];
            const currentXVal = xValues[r];
            colProbSum += prob;
            if (prob > 0) {
                colTerms.push(formatNum(prob));
                colTermsDetailed.push(`P(${currentXVal}, ${currentYVal}) = ${formatNum(prob)}`);
                colCoords.push(`P(${currentXVal}, ${currentYVal})`);
            }
        }

        results.marginalY.push(colProbSum);
        marginalYSteps.push(colTerms.length > 0 ? colTerms.join(' + ') : '0');
        marginalYDetailed.push(colTermsDetailed.length > 0 ? colTermsDetailed.join(' + ') : '0');
        marginalYCoords.push(colCoords.length > 0 ? colCoords.join(' + ') : '0');

        results.expectationY += (colProbSum * currentYVal);
        termsExpY.push(`(${currentYVal} · ${formatNum(colProbSum)})`);
        expYPairs.push({ value: currentYVal, prob: formatNum(colProbSum) });

        results.expectationYSq += (colProbSum * (currentYVal ** 2));
        termsExpYSq.push(`(${currentYVal}^2 · ${formatNum(colProbSum)})`);
        if (colProbSum > 0) {
            termsExpYSqDetailed.push(`(${currentYVal}^2 · ${formatNum(colProbSum)})`);
        }
    }

    // --- FINAL CALCULATIONS ---
    results.varianceX = results.expectationXSq - (results.expectationX ** 2);
    results.varianceY = results.expectationYSq - (results.expectationY ** 2);

    // Prevent negative variance due to floating point errors
    if (results.varianceX < 0) results.varianceX = 0;
    if (results.varianceY < 0) results.varianceY = 0;

    results.stdDevX = Math.sqrt(results.varianceX);
    results.stdDevY = Math.sqrt(results.varianceY);

    results.expectationXY = covarianceSum;
    results.covariance = results.expectationXY - (results.expectationX * results.expectationY);

    // Calculate correlation coefficient
    if ((results.stdDevX * results.stdDevY) === 0) {
        results.correlation = null;
    } else {
        results.correlation = results.covariance / (results.stdDevX * results.stdDevY);
    }

    // --- INDEPENDENCE CHECK ---
    let totalDeviation = 0;
    results.dependencyReasons = []; // Ensure empty array

    for (let r = 0; r < numRows; r++) {
        for (let c = 0; c < numCols; c++) {
            const pX = results.marginalX[r];
            const pY = results.marginalY[c];
            const pXY = jointDist[r][c];
            const expected = pX * pY;
            const diff = Math.abs(pXY - expected);

            totalDeviation += diff;

            if (diff > 0.0001) {
                results.dependencyReasons.push({
                    r: r,
                    c: c,
                    xVal: xValues[r],
                    yVal: yValues[c],
                    pXY: pXY,
                    pX: pX,
                    pY: pY,
                    expected: expected
                });
                results.isIndependent = false;
            }
        }
    }
    results.totalDeviation = totalDeviation;

    // --- STORE EXPLANATION DATA ---
    results.explanations = {
        marginalX: marginalXSteps,
        marginalY: marginalYSteps,
        marginalXDetailed: marginalXDetailed,
        marginalYDetailed: marginalYDetailed,
        marginalXCoords: marginalXCoords,
        marginalYCoords: marginalYCoords,
        expXPairs: expXPairs,
        expYPairs: expYPairs,
        sumDistributionDetails: sumDistributionDetails,
        termsExpXSqDetailed: termsExpXSqDetailed,
        termsExpYSqDetailed: termsExpYSqDetailed,
        termsCovDetailed: termsCovDetailed,
        expX: {
            formula: 'E[X] = \\sum x \\cdot P(X=x)',
            source: 'Summing each X outcome multiplied by its total probability.',
            subst: termsExpX.join(' + '),
            result: formatNum(results.expectationX)
        },
        expY: {
            formula: 'E[Y] = \\sum y \\cdot P(Y=y)',
            source: 'Summing each Y outcome multiplied by its total probability.',
            subst: termsExpY.join(' + '),
            result: formatNum(results.expectationY)
        },
        varX: {
            formula: '\\text{Var}(X) = E[X^2] - (E[X])^2',
            source: 'Subtracting the square of the Expectation from the Expectation of the square.',
            expXSq: formatNum(results.expectationXSq),
            expX: formatNum(results.expectationX),
            subst: `${formatNum(results.expectationXSq)} - (${formatNum(results.expectationX)})^2`,
            result: formatNum(results.varianceX)
        },
        varY: {
            formula: '\\text{Var}(Y) = E[Y^2] - (E[Y])^2',
            source: 'Subtracting the square of the Expectation from the Expectation of the square.',
            expYSq: formatNum(results.expectationYSq),
            expY: formatNum(results.expectationY),
            subst: `${formatNum(results.expectationYSq)} - (${formatNum(results.expectationY)})^2`,
            result: formatNum(results.varianceY)
        },
        stdX: {
            formula: '\\sigma_X = \\sqrt{\\text{Var}(X)}',
            varX: formatNum(results.varianceX),
            result: formatNum(results.stdDevX)
        },
        stdY: {
            formula: '\\sigma_Y = \\sqrt{\\text{Var}(Y)}',
            varY: formatNum(results.varianceY),
            result: formatNum(results.stdDevY)
        },
        cov: {
            formula: '\\text{Cov}(X,Y) = E[XY] - E[X]E[Y]',
            source: 'Measuring how X and Y vary together.',
            expXY: formatNum(results.expectationXY),
            expX: formatNum(results.expectationX),
            expY: formatNum(results.expectationY),
            subst: `${formatNum(results.expectationXY)} - (${formatNum(results.expectationX)} · ${formatNum(results.expectationY)})`,
            result: formatNum(results.covariance)
        },
        corr: {
            formula: '\\rho = \\frac{\\text{Cov}(X,Y)}{\\sigma_X \\sigma_Y}',
            source: 'Normalizing Covariance by the product of standard deviations.',
            cov: formatNum(results.covariance),
            stdX: formatNum(results.stdDevX),
            stdY: formatNum(results.stdDevY),
            subst: `\\frac{${formatNum(results.covariance)}}{${formatNum(results.stdDevX)} · ${formatNum(results.stdDevY)}}`,
            result: formatNum(results.correlation)
        }
    };

    // Store results globally
    calcResults = results;

    // Update Joint Guide to State 3
    if (typeof updateJointGuideAfterCalc === 'function') {
        updateJointGuideAfterCalc();
    }

    // Save to history (only if not loading from history)
    if (saveToHistoryFlag) {
        saveToHistory({
            rows: numRows,
            cols: numCols,
            xValues: xValues,
            yValues: yValues,
            jointDist: jointDist,
            covariance: results.covariance,
            correlation: results.correlation
        });
    }

    // Show results screen
    if (!silent) {
        showResults();
    }
}


function randomizeGrid() {
    const rowsInput = document.getElementById('rows-input');
    const colsInput = document.getElementById('cols-input');

    let numRows = parseInput(rowsInput.value);
    let numCols = parseInput(colsInput.value);

    // 1. Safety: If grid is invalid, default to 3x3 and generate
    if (!Number.isInteger(numRows) || numRows < 2 || numRows > 10) { numRows = 3; rowsInput.value = 3; }
    if (!Number.isInteger(numCols) || numCols < 2 || numCols > 10) { numCols = 3; colsInput.value = 3; }

    // Regenerate the grid structure first to match dimensions
    generateGrid();

    // 2. Randomize X and Y Headers (Integers 0-10)
    // This fills the "Xs and Ys" you asked for
    document.querySelectorAll('.header-input').forEach(input => {
        input.value = Math.floor(Math.random() * 11);
    });

    // 3. Generate Random Probabilities
    let totalWeight = 0;
    const weights = [];

    for (let r = 0; r < numRows; r++) {
        weights[r] = [];
        for (let c = 0; c < numCols; c++) {
            const w = Math.random();
            weights[r][c] = w;
            totalWeight += w;
        }
    }

    // 4. Normalize (Divide by total) so Sum = 1.0
    for (let r = 0; r < numRows; r++) {
        for (let c = 0; c < numCols; c++) {
            const input = document.querySelector(`input.prob-input[data-row="${r}"][data-col="${c}"]`);
            if (input) {
                const realVal = weights[r][c] / totalWeight;
                // We use toFixed(10) for value to ensure precision in the background
                // The formatNum function will handle display later
                input.value = realVal.toFixed(6);
            }
        }
    }

    updateProbabilitySum();
}

// =================== TOGGLE PRECISION (UPDATED) ===================
function togglePrecision(source) {
    // 1. Just update the state
    const isChecked = source ? source.checked : document.getElementById('precision-checkbox').checked;
    highPrecision = isChecked;

    // 2. Sync all other checkboxes visually
    syncPrecisionToggles(isChecked);

    // 3. REMOVED: The auto-calculation logic. 
    // Now the user must click "Calculate" manually to see new precision.
}

function syncPrecisionToggles(checked) {
    document.querySelectorAll('input[onchange="togglePrecision(this)"]').forEach(input => {
        if (input.checked !== checked) {
            input.checked = checked;
        }
    });
}

// =================== NAVIGATION FUNCTIONS ===================
function showResults() {
    // Hide the input screen
    hideElement('input-screen');

    // Hide all detail views
    document.querySelectorAll('.detail-view').forEach(view => {
        hideElement(view);
    });

    // Show the results apps
    showElement('results-screen');
}

function showInputs() {
    // Hide the results apps
    hideElement('results-screen');

    // Hide all detail views
    document.querySelectorAll('.detail-view').forEach(view => {
        hideElement(view);
    });

    // Show the input screen
    showElement('input-screen');
}

function showDetailView(viewId) {
    if (!calcResults) {
        alert('Please calculate results first');
        return;
    }

    // Hide the app grid
    hideElement('results-screen');

    // Show the specific detail view
    const detailView = document.getElementById(viewId);
    if (detailView) {
        populateDetailView(viewId);
        showElement(detailView);
    }
}

function backToResults() {
    // Hide all detail views
    document.querySelectorAll('.detail-view').forEach(view => {
        hideElement(view);
    });

    // Show the app grid
    showElement('results-screen');
}

function switchApp(appName) {
    // Close all modals first (reset state)
    closeWorkModal();
    closeHistoryModal();

    // 1. Hide all main sections
    const apps = ['input-screen', 'results-screen', 'app-binomial', 'app-geometric', 'app-bernoulli', 'app-poisson'];
    apps.forEach(id => hideElement(id));

    // Hide all detail views and remove active classes
    document.querySelectorAll('.detail-view').forEach(v => v.classList.add('hidden'));
    document.querySelectorAll('.menu-btn').forEach(b => b.classList.remove('active'));

    // 2. Reset Scroll
    const container = document.getElementById('screen-scroll-container');
    if (container) container.scrollTop = 0;

    // 3. Update Global State
    currentApp = appName;

    // --- KEY FIX: Use pushState, NOT location.hash ---
    const prettyPath = APP_ROUTES[appName] || 'discrete-probability-calculator';
    window.history.pushState({ app: appName }, '', '/' + prettyPath);
    // ------------------------------------------------

    // 5. Show the specific app & Update Page Title
    if (appName === 'joint') {
        if (calcResults) {
            showElement('results-screen'); // Show results if they exist
        } else {
            showElement('input-screen');
        }
        const btn = document.getElementById('nav-joint');
        if (btn) btn.classList.add('active');
        document.title = "Discrete Probability Calculator - StatSolver";
    } else if (appName === 'bernoulli') {
        showElement('app-bernoulli');
        const btn = document.getElementById('nav-bernoulli');
        if (btn) btn.classList.add('active');
        document.title = "Bernoulli Distribution Calculator - StatSolver";
    } else if (appName === 'poisson') {
        showElement('app-poisson');
        const btn = document.getElementById('nav-poisson');
        if (btn) btn.classList.add('active');
        document.title = "Poisson Distribution Calculator - StatSolver";
    } else if (appName === 'binomial') {
        showElement('app-binomial');
        const btn = document.getElementById('nav-binomial');
        if (btn) btn.classList.add('active');
        document.title = "Binomial Distribution Calculator - StatSolver";
    } else if (appName === 'geometric') {
        showElement('app-geometric');
        const btn = document.getElementById('nav-geometric');
        if (btn) btn.classList.add('active');
        document.title = "Geometric Distribution Calculator - StatSolver";
    }
}

// =================== SHOW WORK MODAL LOGIC ===================
let hintActive = false;

function toggleZeroHint() {
    const container = document.getElementById('work-content');
    const btn = document.getElementById('hint-btn');

    hintActive = !hintActive;

    if (hintActive) {
        container.classList.add('show-zeros-crossed');
        btn.textContent = '💡 Undo Hint';
        btn.classList.add('active');
    } else {
        container.classList.remove('show-zeros-crossed');
        btn.textContent = '💡 Hint: Simplify Zeros';
        btn.classList.remove('active');
    }
}

// =================== COLLAPSIBLE LOGIC (UPDATED) ===================
function toggleCollapsible(button) {
    // Robustly find the content div (it's the next sibling in the HTML)
    const content = button.nextElementSibling;
    const icon = button.querySelector('.collapsible-icon');

    if (!content) return; // Safety check

    // Toggle visibility
    if (content.classList.contains('hidden') || content.style.display === 'none') {
        content.classList.remove('hidden');
        content.style.display = 'block'; // Force show
        if (icon) icon.textContent = '▲';
    } else {
        content.classList.add('hidden');
        content.style.display = 'none'; // Force hide
        if (icon) icon.textContent = '▼';
    }
}

function explain(metric) {
    const modal = document.getElementById('work-modal-overlay');
    const content = document.getElementById('work-content');
    const ex = calcResults ? calcResults.explanations : null;
    let html = '';
    let showHintButton = false;

    // Reset hint state when opening new modal
    hintActive = false;

    // Handle Marginal Sums (e.g., 'marginalX-0')
    if (metric.startsWith('marginal')) {
        const parts = metric.split('-');
        const axis = parts[0].replace('marginal', ''); // 'X' or 'Y'
        const index = parseInt(parts[1]);

        const coords = axis === 'X' ? ex.marginalXCoords[index] : ex.marginalYCoords[index];
        const values = axis === 'X' ? ex.marginalX[index] : ex.marginalY[index];
        const val = axis === 'X' ? calcResults.marginalX[index] : calcResults.marginalY[index];
        const variableLabel = axis === 'X' ? calcResults.xValues[index] : calcResults.yValues[index];
        const rowOrCol = axis === 'X' ? `Row (${axis}=${variableLabel})` : `Column (${axis}=${variableLabel})`;

        html = `
            <div class="step-box">
                <div class="step-title">Finding P(${axis}=${variableLabel})</div>
                <div class="math-row">
                    We need to sum all joint probabilities in ${rowOrCol}.
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Source: Cell Positions</div>
                <div class="math-row">
                    Summing probabilities at these positions:
                    $$ ${coords} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">
                    $$ ${values} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">
                    $$ P(${axis}=${variableLabel}) = ${formatNum(val)} $$
                </div>
            </div>
        `;
    }
    // Handle Sum Distribution (e.g., 'sum-3')
    else if (metric.startsWith('sum')) {
        const zVal = parseFloat(metric.split('-')[1]);
        const prob = calcResults.sumDistribution[zVal];

        // Find all (x,y) pairs that sum to zVal
        const contributors = [];
        calcResults.xValues.forEach((x, rIdx) => {
            calcResults.yValues.forEach((y, cIdx) => {
                if (Math.abs((x + y) - zVal) < 0.0001) { // Handle floating point
                    const pairProb = calcResults.jointDist[rIdx][cIdx];
                    if (pairProb > 0) {
                        contributors.push({ x, y, prob: pairProb });
                    }
                }
            });
        });

        if (contributors.length > 0) {
            // Build pairs list HTML
            const pairsListHTML = contributors.map(p =>
                `P(X=${p.x}, Y=${p.y}) = ${formatNum(p.prob)}`
            ).join('<br>');

            // Build calculation string
            const pairsCalcHTML = contributors.map(p => formatNum(p.prob)).join(' + ');
            const totalProb = contributors.reduce((sum, p) => sum + p.prob, 0);

            html = `
                <div class="step-box">
                    <div class="step-title">Probability of Sum Z = ${zVal}</div>
                    <div class="math-row">$$ P(Z=${zVal}) = \\sum P(X=x, Y=y) \\text{ where } x+y=${zVal} $$</div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 1: Find Contributing Pairs</div>
                    <div class="math-row">
                        We found these pairs that sum to <strong>${zVal}</strong>:
                        <br><br>${pairsListHTML}
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 2: Sum the Probabilities</div>
                    <div class="math-row">
                        $$ ${pairsCalcHTML} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ P(Z=${zVal}) = ${formatNum(totalProb)} $$</div>
                </div>
            `;
        } else {
            html = `<div class="step-box"><div class="math-row">No pairs found for Z=${zVal}</div></div>`;
        }
    }
    // Handle Expectation E[X]
    else if (metric === 'expX') {
        const pairs = ex.expXPairs;
        const pairsListHTML = pairs.map(p => `(X=${p.value}, P=${p.prob})`).join(', ');

        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ ${ex.expX.formula} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Source: Pairing Values with Marginal Probabilities</div>
                <div class="math-row">
                    We pair each X value with its Marginal Probability P(X):
                    <br><strong>${pairsListHTML}</strong>
                    <br>(Marginal probabilities calculated by summing each row in the table)
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">${ex.expX.subst}</div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ E[X] = ${ex.expX.result} $$</div>
            </div>
        `;
    }
    // Handle Expectation E[Y]
    else if (metric === 'expY') {
        const pairs = ex.expYPairs;
        const pairsListHTML = pairs.map(p => `(Y=${p.value}, P=${p.prob})`).join(', ');

        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ ${ex.expY.formula} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Source: Pairing Values with Marginal Probabilities</div>
                <div class="math-row">
                    We pair each Y value with its Marginal Probability P(Y):
                    <br><strong>${pairsListHTML}</strong>
                    <br>(Marginal probabilities calculated by summing each column in the table)
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">${ex.expY.subst}</div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ E[Y] = ${ex.expY.result} $$</div>
            </div>
        `;
    }
    // Handle Variance Var(X)
    else if (metric === 'varX') {
        const expXSqCalc = ex.termsExpXSqDetailed.join(' + ');

        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ ${ex.varX.formula} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Step 1: Calculate E[X²] (Sum of x² · P(x))</div>
                <div class="math-row">
                    ${expXSqCalc}
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Intermediate Result</div>
                <div class="math-row">
                    $$ E[X^2] = ${ex.varX.expXSq} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Step 2: Apply Variance Formula</div>
                <div class="math-row">
                    ${ex.varX.subst}
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ \\text{Var}(X) = ${ex.varX.result} $$</div>
            </div>
        `;
    }
    // Handle Variance Var(Y)
    else if (metric === 'varY') {
        const expYSqCalc = ex.termsExpYSqDetailed.join(' + ');

        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ ${ex.varY.formula} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Step 1: Calculate E[Y²] (Sum of y² · P(y))</div>
                <div class="math-row">
                    ${expYSqCalc}
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Intermediate Result</div>
                <div class="math-row">
                    $$ E[Y^2] = ${ex.varY.expYSq} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Step 2: Apply Variance Formula</div>
                <div class="math-row">
                    ${ex.varY.subst}
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ \\text{Var}(Y) = ${ex.varY.result} $$</div>
            </div>
        `;
    }
    // Handle Covariance
    else if (metric === 'cov') {
        showHintButton = true;

        // Build term-by-term string with span wrappers
        let termsHTML = '';
        ex.termsCovDetailed.forEach((term, idx) => {
            // Check if term contains a zero (x=0 or y=0)
            const isZeroTerm = term.includes('· 0 ·') || term.startsWith('(0 ·');
            const className = isZeroTerm ? 'calc-term zero-term' : 'calc-term';

            if (idx > 0) termsHTML += ' + ';
            termsHTML += `<span class="${className}">${term}</span>`;
        });

        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ ${ex.cov.formula} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Step 1: Calculate E[XY] (Sum of x · y · P(x,y))</div>
                <div class="math-row">
                    ${termsHTML}
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Intermediate Result</div>
                <div class="math-row">
                    $$ E[XY] = ${ex.cov.expXY} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Step 2: Use Previously Calculated Values</div>
                <div class="math-row">
                    $$ E[X] = ${ex.cov.expX} $$
                    $$ E[Y] = ${ex.cov.expY} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">${ex.cov.subst}</div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ \\text{Cov}(X,Y) = ${ex.cov.result} $$</div>
            </div>
        `;
    }
    // Handle Correlation
    else if (metric === 'corr') {
        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ ${ex.corr.formula} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Source: Using Previously Calculated Values</div>
                <div class="math-row">
                    We use the components already computed:
                    $$ \\text{Cov}(X,Y) = \\mathbf{${ex.corr.cov}} $$
                    $$ \\sigma_X = \\mathbf{${ex.corr.stdX}} $$
                    $$ \\sigma_Y = \\mathbf{${ex.corr.stdY}} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">$$ ${ex.corr.subst} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ \\rho = ${ex.corr.result} $$</div>
            </div>
        `;
    }
    // Handle Standard Deviation σ_X
    else if (metric === 'stdX') {
        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ ${ex.stdX.formula} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">
                    $$ \\sqrt{${ex.stdX.varX}} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ \\sigma_X = ${ex.stdX.result} $$</div>
            </div>
        `;
    }
    // Handle Standard Deviation σ_Y
    else if (metric === 'stdY') {
        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ ${ex.stdY.formula} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">
                    $$ \\sqrt{${ex.stdY.varY}} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ \\sigma_Y = ${ex.stdY.result} $$</div>
            </div>
        `;
    }
    // Handle Conditional Given X (condX-row-col)
    else if (metric.startsWith('condX')) {
        const parts = metric.split('-');
        const rIdx = parseInt(parts[1]);
        const cIdx = parseInt(parts[2]);

        const xVal = calcResults.xValues[rIdx];
        const yVal = calcResults.yValues[cIdx];
        const joint = calcResults.jointDist[rIdx][cIdx];
        const marginal = calcResults.marginalX[rIdx];
        const result = marginal > 0 ? joint / marginal : 0;

        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ P(Y=${yVal} | X=${xVal}) = \\frac{P(X=${xVal}, Y=${yVal})}{P(X=${xVal})} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">$$ \\frac{${formatNum(joint)}}{${formatNum(marginal)}} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ = ${formatNum(result)} $$</div>
            </div>
        `;
    }
    // Handle Conditional Given Y (condY-col-row)
    else if (metric.startsWith('condY')) {
        const parts = metric.split('-');
        const cIdx = parseInt(parts[1]); // col index (Y)
        const rIdx = parseInt(parts[2]); // row index (X)

        const xVal = calcResults.xValues[rIdx];
        const yVal = calcResults.yValues[cIdx];
        const joint = calcResults.jointDist[rIdx][cIdx];
        const marginal = calcResults.marginalY[cIdx];
        const result = marginal > 0 ? joint / marginal : 0;

        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ P(X=${xVal} | Y=${yVal}) = \\frac{P(X=${xVal}, Y=${yVal})}{P(Y=${yVal})} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">$$ \\frac{${formatNum(joint)}}{${formatNum(marginal)}} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ = ${formatNum(result)} $$</div>
            </div>
        `;
    }
    // Handle Binomial Distribution
    else if (metric.startsWith('binomial')) {
        if (!binomialResults) {
            html = '<p>Please calculate Binomial distribution first.</p>';
        } else {
            const k = parseInt(metric.split('-')[1]);
            const n = binomialResults.n;
            const p = binomialResults.p;
            const prob = binomialResults.distribution[k].prob;
            const nCrValue = nCr(n, k);
            const pPowerK = Math.pow(p, k);
            const qPowerNK = Math.pow(1 - p, n - k);

            html = `
                <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ P(X = k) = \\binom{n}{k} p^k (1-p)^{n-k} $$</div>
                </div>
                <div class="step-box">
                    <div class="step-title">Source: Binomial Probability</div>
                    <div class="math-row">
                        We have <strong>n = ${n}</strong> trials, <strong>p = ${formatNum(p)}</strong> success probability, and we want <strong>k = ${k}</strong> successes.
                    </div>
                </div>

                    <div class="step-title">Step 1: Calculate Binomial Coefficient</div>
                    <div class="math-row">
                        $$ \\binom{${n}}{${k}} = \\frac{${n}!}{${k}! \\cdot (${n}-${k})!} = ${formatNum(nCrValue)} $$
                    </div>
                </div >
                <div class="step-box">
                    <div class="step-title">Step 2: Calculate Powers</div>
                    <div class="math-row">
                        p<sup>${k}</sup> = ${formatNum(p)}<sup>${k}</sup> = ${formatNum(pPowerK)}
                        <br>
                        (1-p)<sup>${n - k}</sup> = ${formatNum(1 - p)}<sup>${n - k}</sup> = ${formatNum(qPowerNK)}
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 3: Multiply All Components</div>
                    <div class="math-row">
                        ${formatNum(nCrValue)} · ${formatNum(pPowerK)} · ${formatNum(qPowerNK)}
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ P(X = ${k}) = ${formatNum(prob)} $$</div>
                </div>
    `;
        }
    }
    // Handle Bernoulli 0/1
    else if (metric === 'bernoulli-0' || metric === 'bernoulli-1') {
        if (!bernoulliResults) {
            html = '<p>Please calculate Bernoulli distribution first.</p>';
        } else {
            const isOne = metric === 'bernoulli-1';
            const k = isOne ? 1 : 0;
            const p = bernoulliResults.p;
            const prob = isOne ? p : (1 - p);

            html = `
                <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ P(X = k) = \\begin{cases} p & \\text{if } k=1 \\\\ 1-p & \\text{if } k=0 \\end{cases} $$</div>
                </div>
                <div class="step-box">
                    <div class="step-title">Explanation</div>
                    <div class="math-row">
                        We want to find the probability of <strong>${k === 1 ? 'Success (1)' : 'Failure (0)'}</strong>.
                        <br>
                        Given probability of success <strong>p = ${p}</strong>.
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Calculation</div>
                    <div class="math-row">
                        ${isOne ? `$$ P(X=1) = p = ${formatNum(prob)} $$` : `$$ P(X=0) = 1 - p = 1 - ${p} = ${formatNum(prob)} $$`}
                    </div>
                </div>
            `;
        }
    }
    // Handle Bernoulli Statistics
    else if (metric === 'bern-mean') {
        if (!bernoulliResults) {
            html = '<p>Please calculate Bernoulli distribution first.</p>';
        } else {
            const p = bernoulliResults.p;
            html = `
                <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ E[X] = p $$</div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ E[X] = ${formatNum(p)} $$</div>
                </div>
            `;
        }
    } else if (metric === 'bern-var') {
        if (!bernoulliResults) {
            html = '<p>Please calculate Bernoulli distribution first.</p>';
        } else {
            const p = bernoulliResults.p;
            const variance = bernoulliResults.variance;
            html = `
                <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ \\text{Var}(X) = p(1-p) $$</div>
                </div>
                <div class="step-box">
                    <div class="step-title">Substitution</div>
                    <div class="math-row">$$ ${formatNum(p)} (1 - ${formatNum(p)}) = ${formatNum(p)} (${formatNum(1 - p)}) $$</div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ \\text{Var}(X) = ${formatNum(variance)} $$</div>
                </div>
            `;
        }
    } else if (metric.startsWith('poisson')) {
        if (!poissonResults) {
            html = '<p>Please calculate Poisson distribution first.</p>';
        } else {
            const k = parseInt(metric.split('-')[1]);
            const lambda = poissonResults.lambda;
            const prob = poissonResults.distribution.find(d => d.k === k)?.prob || 0;
            const lambdaPowerK = Math.pow(lambda, k);
            const ePowerNegLambda = Math.exp(-lambda);
            const kFact = factorial(k);

            html = `
                <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ P(X=k) = \\frac{\\lambda^k e^{-\\lambda}}{k!} $$</div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 1: Components</div>
                    <div class="math-row">
                        $$ \\lambda = ${lambda}, \\quad k = ${k} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 2: Calculate Terms</div>
                    <div class="math-row">
                        $$ \\lambda^k = ${formatNum(lambdaPowerK)} $$
                        <br>
                        $$ e^{-\\lambda} = e^{-${lambda}} = ${formatNum(ePowerNegLambda)} $$
                        <br>
                        $$ k! = ${kFact} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ P(X=${k}) = ${formatNum(prob)} $$</div>
                </div>
            `;
        }
    }
    // Handle Poisson Stats
    else if (metric === 'poi-mean') {
        const lambda = poissonResults.lambda;
        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ E[X] = \\lambda $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ E[X] = ${formatNum(lambda)} $$</div>
            </div>
        `;
    }
    else if (metric === 'poi-var') {
        const lambda = poissonResults.lambda;
        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ \\text{Var}(X) = \\lambda $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ \\text{Var}(X) = ${formatNum(lambda)} $$</div>
            </div>
        `;
    }
    else if (metric === 'poi-std') {
        const lambda = poissonResults.lambda;
        const std = Math.sqrt(lambda);
        html = `
            <div class="step-box">
                <div class="step-title">Formula</div>
                <div class="math-row">$$ \\sigma_X = \\sqrt{\\lambda} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">$$ \\sqrt{${lambda}} $$</div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">$$ \\sigma_X = ${formatNum(std)} $$</div>
            </div>
        `;
    }
    // Handle Binomial Statistics
    else if (metric === 'bin-mean') {
        if (!binomialResults) {
            html = '<p>Please calculate Binomial distribution first.</p>';
        } else {
            const n = binomialResults.n;
            const p = binomialResults.p;
            const mean = binomialResults.mean;

            html = `
        <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ \\mu = n \\cdot p $$</div>
                </div >
                <div class="step-box">
                    <div class="step-title">Source: Binomial Mean</div>
                    <div class="math-row">
                        We have <strong>n = ${n}</strong> trials and <strong>p = ${formatNum(p)}</strong> success probability.
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Substitution</div>
                    <div class="math-row">
                        $$ ${n} \\cdot ${formatNum(p)} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ \\mu = ${formatNum(mean)} $$</div>
                </div>
    `;
        }
    }
    else if (metric === 'bin-var') {
        if (!binomialResults) {
            html = '<p>Please calculate Binomial distribution first.</p>';
        } else {
            const n = binomialResults.n;
            const p = binomialResults.p;
            const variance = binomialResults.variance;

            html = `
        <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ \\sigma^2 = n \\cdot p(1-p) $$</div>
                </div >
                <div class="step-box">
                    <div class="step-title">Source: Binomial Variance</div>
                    <div class="math-row">
                        We have <strong>n = ${n}</strong> trials and <strong>p = ${formatNum(p)}</strong> success probability.
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Substitution</div>
                    <div class="math-row">
                        $$ ${n} \\cdot ${formatNum(p)} \\cdot ${formatNum(1 - p)} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ \\sigma^2 = ${formatNum(variance)} $$</div>
                </div>
    `;
        }
    }
    else if (metric === 'bin-std') {
        if (!binomialResults) {
            html = '<p>Please calculate Binomial distribution first.</p>';
        } else {
            const n = binomialResults.n;
            const p = binomialResults.p;
            const stdDev = binomialResults.stdDev;
            const variance = binomialResults.variance;

            html = `
        <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ \\sigma = \\sqrt{n \\cdot p(1-p)} $$</div>
                </div >
                <div class="step-box">
                    <div class="step-title">Source: Binomial Standard Deviation</div>
                    <div class="math-row">
                        We have <strong>n = ${n}</strong> trials and <strong>p = ${formatNum(p)}</strong> success probability.
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 1: Calculate Variance</div>
                    <div class="math-row">
                        $$ \\sigma^2 = ${n} \\cdot ${formatNum(p)} \\cdot ${formatNum(1 - p)} = ${formatNum(variance)} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 2: Take Square Root</div>
                    <div class="math-row">
                        $$ \\sigma = \\sqrt{${formatNum(variance)}} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ \\sigma = ${formatNum(stdDev)} $$</div>
                </div>
    `;
        }
    }
    // Handle Geometric Statistics
    else if (metric === 'geo-mean') {
        if (!geometricResults) {
            html = '<p>Please calculate Geometric distribution first.</p>';
        } else {
            const p = geometricResults.p;
            const mean = geometricResults.mean;

            html = `
        <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ \\mu = \\frac{1}{p} $$</div>
                </div >
                <div class="step-box">
                    <div class="step-title">Source: Geometric Mean</div>
                    <div class="math-row">
                        We have success probability <strong>p = ${formatNum(p)}</strong>.
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Substitution</div>
                    <div class="math-row">
                        $$ \\mu = \\frac{1}{${formatNum(p)}} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ \\mu = ${formatNum(mean)} $$</div>
                </div>
    `;
        }
    }
    else if (metric === 'geo-var') {
        if (!geometricResults) {
            html = '<p>Please calculate Geometric distribution first.</p>';
        } else {
            const p = geometricResults.p;
            const variance = geometricResults.variance;

            html = `
        <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ \\sigma^2 = \\frac{1-p}{p^2} $$</div>
                </div >
                <div class="step-box">
                    <div class="step-title">Source: Geometric Variance</div>
                    <div class="math-row">
                        We have success probability <strong>p = ${formatNum(p)}</strong>.
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Substitution</div>
                    <div class="math-row">
                        $$ \\sigma^2 = \\frac{${formatNum(1 - p)}}{${formatNum(p)}^2} = \\frac{${formatNum(1 - p)}}{${formatNum(p * p)}} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ \\sigma^2 = ${formatNum(variance)} $$</div>
                </div>
    `;
        }
    }
    else if (metric === 'geo-std') {
        if (!geometricResults) {
            html = '<p>Please calculate Geometric distribution first.</p>';
        } else {
            const p = geometricResults.p;
            const stdDev = geometricResults.stdDev;
            const variance = geometricResults.variance;

            html = `
        <div class="step-box">
                    <div class="step-title">Formula</div>
                    <div class="math-row">$$ \\sigma = \\sqrt{\\frac{1-p}{p^2}} $$</div>
                </div >
                <div class="step-box">
                    <div class="step-title">Source: Geometric Standard Deviation</div>
                    <div class="math-row">
                        We have success probability <strong>p = ${formatNum(p)}</strong>.
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 1: Calculate Variance</div>
                    <div class="math-row">
                        $$ \\sigma^2 = \\frac{${formatNum(1 - p)}}{${formatNum(p)}^2} = ${formatNum(variance)} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 2: Take Square Root</div>
                    <div class="math-row">
                        $$ \\sigma = \\sqrt{${formatNum(variance)}} $$
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ \\sigma = ${formatNum(stdDev)} $$</div>
                </div>
    `;
        }
    }
    // Handle Geometric Distribution
    else if (metric.startsWith('geometric')) {
        if (!geometricResults) {
            html = '<p>Please calculate Geometric distribution first.</p>';
        } else {
            const k = parseInt(metric.split('-')[1]);
            const p = geometricResults.p;
            const prob = geometricResults.distribution.find(d => d.k === k)?.prob || 0;
            const qPowerKMinus1 = Math.pow(1 - p, k - 1);

            html = `
        <div class="step-box">
                    <div class="step-title">Geometric Probability Calculation</div>
                    <div class="math-row">$$ P(X = k) = (1-p)^{k-1} \\cdot p $$</div>
                </div >
                <div class="step-box">
                    <div class="step-title">Source: Geometric Probability</div>
                    <div class="math-row">
                        Probability that the first success occurs on trial <strong>k = ${k}</strong>.
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 1: Calculate (1-p)<sup>k-1</sup></div>
                    <div class="math-row">
                        (1-p)<sup>${k}-1</sup> = ${formatNum(1 - p)}<sup>${k - 1}</sup> = ${formatNum(qPowerKMinus1)}
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Step 2: Multiply by p</div>
                    <div class="math-row">
                        ${formatNum(qPowerKMinus1)} · ${formatNum(p)}
                    </div>
                </div>
                <div class="step-box">
                    <div class="step-title">Result</div>
                    <div class="math-row">$$ P(X = ${k}) = ${formatNum(prob)} $$</div>
                </div>
    `;
        }
    }
    // Handle Dependency Violation
    else if (metric.startsWith('dependency')) {
        const parts = metric.split('-');
        const rIdx = parseInt(parts[1]);
        const cIdx = parseInt(parts[2]);

        const xVal = calcResults.xValues[rIdx];
        const yVal = calcResults.yValues[cIdx];
        const joint = calcResults.jointDist[rIdx][cIdx];
        const pX = calcResults.marginalX[rIdx];
        const pY = calcResults.marginalY[cIdx];
        const expected = pX * pY;

        html = `
        <div class="step-box">
                <div class="step-title">Formula for Independence</div>
                <div class="math-row">$$ P(X) \\cdot P(Y) = P(X, Y) $$</div>
            </div >
            <div class="step-box">
                <div class="step-title">Source: Comparing Marginal Product vs Joint Probability</div>
                <div class="math-row">
                    We multiply the Marginal Probability of Row X=${xVal} by the Marginal Probability of Column Y=${yVal}.
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Substitution</div>
                <div class="math-row">
                    $$ ${formatNum(pX)} \\cdot ${formatNum(pY)} \\stackrel{?}{=} ${formatNum(joint)} $$
                </div>
            </div>
            <div class="step-box">
                <div class="step-title">Result</div>
                <div class="math-row">
                    $$ ${formatNum(expected)} \\neq ${formatNum(joint)} $$ 
                    <br>(Mismatch found, therefore Dependent)
                </div>
            </div>
    `;
    }
    else {
        html = '<p>No explanation available.</p>';
    }

    content.innerHTML = html;

    // Add or remove hint button based on context
    let hintBtn = document.getElementById('hint-btn');
    if (showHintButton) {
        if (!hintBtn) {
            hintBtn = document.createElement('button');
            hintBtn.id = 'hint-btn';
            hintBtn.className = 'hint-btn';
            hintBtn.onclick = toggleZeroHint;
            document.querySelector('.work-modal').appendChild(hintBtn);
        }
        hintBtn.textContent = '💡 Hint: Simplify Zeros';
        hintBtn.classList.remove('active');
        showElement(hintBtn);
    } else if (hintBtn) {
        hideElement(hintBtn);
    }

    showElement(modal);

    // Trigger MathJax Render
    if (window.MathJax) {
        MathJax.typesetPromise([content]).catch((err) => console.log(err));
    }
}

// REMOVED: showWork() function is no longer needed.

function closeWorkModal() {
    hideElement('work-modal-overlay');
}

// =================== DETAIL VIEW POPULATION ===================
function populateDetailView(viewId) {
    const r = calcResults;

    switch (viewId) {
        case 'detail-joint':
            populateJointDistribution();
            break;
        case 'detail-marginal':
            populateMarginalDistribution();
            break;
        case 'detail-sum':
            populateSumDistribution();
            break;
        case 'detail-dependency':
            populateDependencyCheck();
            break;
        case 'detail-expectation':
            populateExpectationVariance();
            break;
        case 'detail-covariance':
            populateCovarianceCorrelation();
            break;
        case 'detail-conditional':
            populateConditionalProbability();
            break;
    }
}

function populateJointDistribution() {
    const r = calcResults;
    let html = '<table class="results-table"><thead><tr><th></th>';

    // Y headers
    r.yValues.forEach(y => {
        html += `<th>Y=${y}</th>`;
    });
    html += '<th class="total-header">Total</th></tr></thead><tbody>';

    // Data rows
    r.xValues.forEach((x, rowIdx) => {
        html += `<tr><th>X=${x}</th>`;
        r.yValues.forEach((y, colIdx) => {
            const prob = r.jointDist[rowIdx][colIdx];

            // Dynamic Heatmap Opacity
            const opacity = r.maxProb > 0 ? (prob / r.maxProb) * 0.8 : 0;
            const style = `style="background-color: rgba(52, 152, 219, ${opacity}); color: ${opacity > 0.5 ? 'white' : 'inherit'}"`;

            // Multimodal Check
            let modeClass = '';
            let starHtml = '';
            const isMode = r.modeCoordsList.some(coord => coord.r === rowIdx && coord.c === colIdx);

            if (isMode) {
                modeClass = 'mode-cell';
                starHtml = '<div class="mode-star">★</div>';
            }

            // Tooltip
            const tooltip = `P(X = ${x}, Y = ${y}) = ${formatNum(prob)}`;

            html += `<td class="tooltip-cell ${modeClass}" ${style} data-tooltip="${tooltip}">
        ${starHtml}${formatNum(prob)}
                     </td>`;
        });

        // Row Total (Marginal X)
        html += `<td class="total-cell">
        <span class="interactive-result" data-explain="marginalX-${rowIdx}">
            ${formatNum(r.marginalX[rowIdx])}
        </span>
                 </td></tr>`;
    });

    // Bottom Total Row (Marginal Y)
    html += '<tr><th class="total-header">Total</th>';
    r.marginalY.forEach((val, colIdx) => {
        html += `<td class="total-cell">
        <span class="interactive-result" data-explain="marginalY-${colIdx}">
            ${formatNum(val)}
        </span>
                 </td>`;
    });

    // Grand Total Checkmark
    html += '<td class="total-cell total-header">1.000 <span style="color:#2ecc71">✓</span></td></tr>';

    html += '</tbody></table>';

    // Add Legend
    html += `
        <div style="margin-top: 10px; font-size: 0.85rem; color: #7f8c8d; display: flex; align-items: center; gap: 8px;">
            <div style="width: 16px; height: 16px; background: #f1c40f; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 10px; color: white;">★</div>
            Indicates the Mode(Most likely outcome).
        </div>
        `;

    document.getElementById('joint-table').innerHTML = html;
}

function populateMarginalDistribution() {
    const r = calcResults;

    // --- X Distribution ---
    let htmlX = `
            <div class="quick-stats" style="margin-bottom: 10px;">
                <div class="quick-stat-item">μ<sub>X</sub> = ${formatNum(r.expectationX)}</div>
                <div class="quick-stat-item">σ<sub>X</sub> = ${formatNum(r.stdDevX)}</div>
            </div>
            <table class="results-table"><thead><tr><th>X</th><th>P(X)</th></tr></thead><tbody>`;

    r.xValues.forEach((x, i) => {
        htmlX += `<tr><td>${x}</td><td><span class="interactive-result" data-explain="marginalX-${i}">${formatNum(r.marginalX[i])}</span></td></tr>`;
    });
    htmlX += '</tbody></table>';

    // --- Y Distribution ---
    let htmlY = `
            <div class="quick-stats" style="margin-bottom: 10px;">
                <div class="quick-stat-item">μ<sub>Y</sub> = ${formatNum(r.expectationY)}</div>
                <div class="quick-stat-item">σ<sub>Y</sub> = ${formatNum(r.stdDevY)}</div>
            </div>
            <table class="results-table"><thead><tr><th>Y</th><th>P(Y)</th></tr></thead><tbody>`;

    r.yValues.forEach((y, i) => {
        htmlY += `<tr><td>${y}</td><td><span class="interactive-result" data-explain="marginalY-${i}">${formatNum(r.marginalY[i])}</span></td></tr>`;
    });
    htmlY += '</tbody></table>';

    // FORCE use of innerHTML
    document.getElementById('marginal-x-table').innerHTML = htmlX;
    document.getElementById('marginal-y-table').innerHTML = htmlY;
}

function populateSumDistribution() {
    const r = calcResults;

    // Calculate Stats for Z
    let meanZ = 0;
    let meanZSq = 0;
    const sortedKeys = Object.keys(r.sumDistribution).map(Number).sort((a, b) => a - b);

    sortedKeys.forEach(z => {
        const prob = r.sumDistribution[z];
        meanZ += z * prob;
        meanZSq += (z * z) * prob;
    });

    const varZ = meanZSq - (meanZ * meanZ);
    // Tolerance check for match
    const sumMeans = r.expectationX + r.expectationY;
    const match = Math.abs(meanZ - sumMeans) < 0.0001;

    // Stats Header HTML
    const statsHtml = `
        <div class="quick-stats" style="flex-direction: column; align-items: center; gap: 0.5rem; margin-bottom: 0;">
            <div style="display:flex; gap: 2rem;">
                <div class="quick-stat-item">
                    <span class="quick-stat-label">μ<sub>Z</sub> =</span>
                    <span class="quick-stat-value">${formatNum(meanZ)}</span>
                </div>
                <div class="quick-stat-item">
                    <span class="quick-stat-label">Var(Z) =</span>
                    <span class="quick-stat-value">${formatNum(varZ)}</span>
                </div>
            </div>
            ${match ? `<div style="color: #27ae60; font-weight: 600; font-size: 0.9rem;">✓ Matches E[X] + E[Y] (${formatNum(sumMeans)})</div>` : ''}
        </div>
    `;

    document.getElementById('sum-stats').innerHTML = statsHtml;

    // Table & Histogram
    let html = '<table class="results-table"><thead><tr><th>Z = X + Y</th><th>P(Z)</th><th class="cumulative-cell">P(Z ≤ z)</th></tr></thead><tbody>';
    let histHtml = '';
    const maxProb = Math.max(...Object.values(r.sumDistribution));
    let cumulativeProb = 0;

    sortedKeys.forEach(z => {
        const prob = r.sumDistribution[z];
        cumulativeProb += prob;

        // Table Row
        html += `<tr>
            <td>${z}</td>
            <td>
                <span class="interactive-result" data-explain="sum-${z}">${formatNum(prob)}</span>
            </td>
            <td class="cumulative-cell">${formatNum(cumulativeProb)}</td>
        </tr>`;

        // Histogram Bar (Clickable)
        const heightPct = maxProb > 0 ? (prob / maxProb) * 100 : 0;
        histHtml += `
            <div class="hist-bar-group">
                <div class="hist-bar" style="height: ${heightPct}%; cursor: pointer;" 
                     data-prob="${formatNum(prob)}"
                     data-explain="sum-${z}"></div>
                <div class="hist-label">${z}</div>
            </div>
        `;
    });

    html += '</tbody></table>';
    document.getElementById('sum-table').innerHTML = html;
    document.getElementById('sum-histogram').innerHTML = histHtml;
}

function populateDependencyCheck() {
    const r = calcResults;
    const statusEl = document.getElementById('dependency-status');
    const reasonsEl = document.getElementById('dependency-reasons');

    if (r.isIndependent) {
        statusEl.innerHTML = '<span class="status-independent">✓ Independent</span>';
        statusEl.innerHTML += '<p class="status-desc">All joint probabilities equal the product of marginal probabilities.</p>';
        reasonsEl.innerHTML = '';
    } else {
        statusEl.innerHTML = '<span class="status-dependent">✗ Dependent</span>';
        statusEl.innerHTML += '<p class="status-desc">X and Y are NOT independent. Violations found (Click to explain):</p>';

        let html = '<ul class="reason-list">';
        r.dependencyReasons.forEach(item => {
            const reasonText = `P(X=${item.xVal}, Y=${item.yVal}) is ${formatNum(item.pXY)} but P(X)·P(Y) is ${formatNum(item.expected)}`;
            html += `<li data-explain="dependency-${item.r}-${item.c}">${reasonText}</li>`;
        });
        html += '</ul>';

        // Add Total Deviation
        html += `
            <div class="stats-container" style="margin-top: 1rem; text-align: center;">
                <div class="stat-label">Total Deviation (Sum of |P<sub>obs</sub> - P<sub>exp</sub>|)</div>
                <div class="stat-value" style="font-size: 1.4rem; margin-top: 0.5rem; color: #e74c3c;">${formatNum(r.totalDeviation)}</div>
            </div>
        `;

        reasonsEl.innerHTML = html;
    }
}

function populateExpectationVariance() {
    const r = calcResults;
    const html = `
        <div class="stat-row"><span class="stat-label">E[X]</span><span class="stat-value interactive-result" data-explain="expX">${formatNum(r.expectationX)}</span></div>
        <div class="stat-row"><span class="stat-label">E[Y]</span><span class="stat-value interactive-result" data-explain="expY">${formatNum(r.expectationY)}</span></div>
        <div class="stat-row"><span class="stat-label">Var(X)</span><span class="stat-value interactive-result" data-explain="varX">${formatNum(r.varianceX)}</span></div>
        <div class="stat-row"><span class="stat-label">Var(Y)</span><span class="stat-value interactive-result" data-explain="varY">${formatNum(r.varianceY)}</span></div>
        <div class="stat-row"><span class="stat-label">σ_X</span><span class="stat-value interactive-result" data-explain="stdX">${formatNum(r.stdDevX)}</span></div>
        <div class="stat-row"><span class="stat-label">σ_Y</span><span class="stat-value interactive-result" data-explain="stdY">${formatNum(r.stdDevY)}</span></div>
    `;
    document.getElementById('expectation-stats').innerHTML = html;
}

function populateCovarianceCorrelation() {
    const r = calcResults;
    const html = `
        <div class="stat-row"><span class="stat-label">Cov(X, Y)</span><span class="stat-value interactive-result" data-explain="cov">${formatNum(r.covariance)}</span></div>
        <div class="stat-row"><span class="stat-label">ρ (Correlation)</span><span class="stat-value interactive-result" data-explain="corr">${formatNum(r.correlation)}</span></div>
    `;
    document.getElementById('covariance-stats').innerHTML = html;

    // Interpretation
    const corrEl = document.getElementById('correlation-interpretation');
    const corrVal = r.correlation;
    let interpretation = '';

    if (corrVal === null) {
        interpretation = 'Correlation is undefined because at least one variable has zero variance.';
    } else if (Math.abs(corrVal) < 0.0001) {
        interpretation = 'No linear relationship between X and Y.';
    } else if (corrVal > 0) {
        interpretation = 'Positive relationship: When X increases, Y tends to increase.';
    } else {
        interpretation = 'Negative relationship: When X increases, Y tends to decrease.';
    }

    if (corrVal !== null && Math.abs(corrVal) > 0.7) {
        interpretation += ' <strong>Strong correlation.</strong>';
    } else if (corrVal !== null && Math.abs(corrVal) > 0.3) {
        interpretation += ' <strong>Moderate correlation.</strong>';
    } else if (corrVal !== null && Math.abs(corrVal) > 0.0001) {
        interpretation += ' <strong>Weak correlation.</strong>';
    }

    corrEl.innerHTML = `<p>${interpretation}</p>`;

    // Update Detailed Interpretation (Collapsible)
    const detailsEl = document.getElementById('covariance-details');
    const relationStr = corrVal === null
        ? 'undefined'
        : (Math.abs(corrVal) < 0.3 ? 'loose' : (Math.abs(corrVal) > 0.7 ? 'strong' : 'moderate'));
    const correlationDetail = corrVal === null
        ? 'Correlation cannot be normalized because at least one standard deviation is zero.'
        : `Since ${formatNum(corrVal)} is ${Math.abs(corrVal) < 0.1 ? 'close to 0' : (Math.abs(corrVal) > 0.9 ? 'close to 1' : 'somewhere in between')}, X and Y have a <strong>${relationStr} relationship</strong>.`;

    detailsEl.innerHTML = `
        <div class="collapsible-section">
            <button class="collapsible-btn" data-toggle-collapsible>
                <span>What does this mean?</span>
                <span class="collapsible-icon">▼</span>
            </button>
            <div class="collapsible-content" style="display: none;">
                <p style="margin-top: 0.5rem;">
                    Covariance measures the <em>direction</em> of the relationship (${r.covariance >= 0 ? '+' : '−'}). 
                    Correlation measures the <em>strength</em> (normalized to -1 ... 1). 
                    ${correlationDetail}
                </p>
            </div>
        </div>
    `;

    // Render Scatter Plot
    setTimeout(renderScatterPlot, 100); // Small delay to ensure display:block is applied
}

function renderScatterPlot() {
    const canvas = document.getElementById('covarianceChart');
    if (!canvas) return;

    // Check if canvas is visible (width > 0)
    if (canvas.clientWidth === 0) return;

    const ctx = canvas.getContext('2d');
    const r = calcResults;

    // Use internal dimensions to match CSS width/height if needed, or fixed 
    // canvas.width/height is set in HTML to 600x300
    const width = canvas.width;
    const height = canvas.height;
    const padding = 40;

    ctx.clearRect(0, 0, width, height);

    // Draw Axes
    ctx.beginPath();
    ctx.strokeStyle = '#bdc3c7';
    ctx.lineWidth = 2;
    // Y Axis
    ctx.moveTo(padding, padding);
    ctx.lineTo(padding, height - padding);
    // X Axis
    ctx.lineTo(width - padding, height - padding);
    ctx.stroke();

    // Scales
    const xMin = Math.min(...r.xValues);
    const xMax = Math.max(...r.xValues);
    const yMin = Math.min(...r.yValues);
    const yMax = Math.max(...r.yValues);

    // Check for single point range to avoid divide by zero
    const xRange = xMax - xMin || 1;
    const yRange = yMax - yMin || 1;

    const xScale = (val) => padding + ((val - xMin) / xRange) * (width - 2 * padding);
    // Flip Y scale
    const yScale = (val) => (height - padding) - ((val - yMin) / yRange) * (height - 2 * padding);

    // Plot Points (Weighted Circles)
    r.xValues.forEach((x, rIdx) => {
        r.yValues.forEach((y, cIdx) => {
            const prob = r.jointDist[rIdx][cIdx];
            if (prob > 0) {
                let cx = xScale(x);
                let cy = yScale(y);
                const radius = Math.max(prob * 20, 3); // Radius proportional to probability (min 3px for visibility)

                // Ensure circles don't get cut off at edges
                cx = Math.max(padding + radius, Math.min(width - padding - radius, cx));
                cy = Math.max(padding + radius, Math.min(height - padding - radius, cy));

                ctx.beginPath();
                ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
                ctx.fillStyle = 'rgba(52, 152, 219, 0.6)';
                ctx.fill();
                ctx.strokeStyle = '#2980b9';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        });
    });

    // Draw Regression Line (y = a + bx)
    // b = Cov / Var(X)
    // a = MeanY - b * MeanX
    if (r.varianceX > 0.0001) {
        const b = r.covariance / r.varianceX;
        const a = r.expectationY - b * r.expectationX;

        // Calculate start and end points of line within range
        const xStart = xMin;
        const yStart = a + b * xStart;
        const xEnd = xMax;
        const yEnd = a + b * xEnd;

        ctx.beginPath();
        ctx.moveTo(xScale(xStart), yScale(yStart));
        ctx.lineTo(xScale(xEnd), yScale(yEnd));
        ctx.strokeStyle = '#e74c3c';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Add label "Trend"
        ctx.fillStyle = '#e74c3c';
        ctx.font = '12px Inter';
        ctx.textAlign = 'left';
        ctx.fillText('Trend Line', xScale(xEnd) + 5, yScale(yEnd));
    }

    // Axis Labels
    ctx.fillStyle = '#2c3e50';
    ctx.font = '12px Inter';
    ctx.textAlign = 'center';
    r.xValues.forEach(x => {
        ctx.fillText(x, xScale(x), height - padding + 20);
    });

    ctx.textAlign = 'right';
    r.yValues.forEach(y => {
        ctx.fillText(y, padding - 10, yScale(y) + 4);
    });
}

function switchTab(tabId) {
    // Hide all content
    document.querySelectorAll('.cond-content').forEach(el => {
        hideElement(el);
    });

    // Show selected
    showElement(`cond-content-${tabId}`);

    // Update button states
    const btns = document.querySelectorAll('.tab-btn');
    btns.forEach(btn => {
        btn.classList.remove('active');
        if (btn.getAttribute('onclick').includes(tabId)) {
            btn.classList.add('active');
        }
    });
}

function populateConditionalProbability() {
    const r = calcResults;

    // --- Given X (P(Y|X)) ---
    let htmlX = '<table class="results-table"><thead><tr><th>Given X</th>';
    r.yValues.forEach(y => htmlX += `<th>P(Y=${y}|X)</th>`);
    htmlX += '<th>Sum</th></tr></thead><tbody>';

    r.xValues.forEach((x, rowIdx) => {
        const marginalProb = r.marginalX[rowIdx];
        htmlX += `<tr><td><strong>X=${x}</strong></td>`;

        let rowSum = 0;

        r.yValues.forEach((y, colIdx) => {
            const jointProb = r.jointDist[rowIdx][colIdx];
            let condProb = 0;

            if (marginalProb > 0) {
                condProb = jointProb / marginalProb;
            }

            rowSum += condProb;

            // Heatmap
            const opacity = condProb * 0.8;
            const style = `style="background-color: rgba(52, 152, 219, ${opacity}); color: ${opacity > 0.5 ? 'white' : 'inherit'}"`;

            htmlX += `<td ${style}>
                <span class="interactive-result" style="color: inherit; border-bottom-color: currentColor;" data-explain="condX-${rowIdx}-${colIdx}">
                    ${formatNum(condProb)}
                </span>
            </td>`;
        });

        htmlX += `<td class="total-cell">${formatNum(rowSum)}</td></tr>`;
    });
    htmlX += '</tbody></table>';
    document.getElementById('cond-table-given-x').innerHTML = htmlX;

    // --- Given Y (P(X|Y)) ---
    let htmlY = '<table class="results-table"><thead><tr><th>Given Y</th>';
    r.xValues.forEach(x => htmlY += `<th>P(X=${x}|Y)</th>`);
    htmlY += '<th>Sum</th></tr></thead><tbody>';

    r.yValues.forEach((y, colIdx) => {
        const marginalProb = r.marginalY[colIdx];
        htmlY += `<tr><td><strong>Y=${y}</strong></td>`;

        let rowSum = 0;

        r.xValues.forEach((x, rowIdx) => {
            const jointProb = r.jointDist[rowIdx][colIdx];
            let condProb = 0;

            if (marginalProb > 0) {
                condProb = jointProb / marginalProb;
            }

            rowSum += condProb;

            const opacity = condProb * 0.8;
            const style = `style="background-color: rgba(52, 152, 219, ${opacity}); color: ${opacity > 0.5 ? 'white' : 'inherit'}"`;

            htmlY += `<td ${style}>
                <span class="interactive-result" style="color: inherit; border-bottom-color: currentColor;" data-explain="condY-${colIdx}-${rowIdx}">
                    ${formatNum(condProb)}
                </span>
            </td>`;
        });

        htmlY += `<td class="total-cell">${formatNum(rowSum)}</td></tr>`;
    });
    htmlY += '</tbody></table>';
    document.getElementById('cond-table-given-y').innerHTML = htmlY;
}

// =================== BINOMIAL DISTRIBUTION CALCULATOR ===================
function calculateBinomial() {
    const nInput = document.getElementById('binomial-n');
    const pInput = document.getElementById('binomial-p');

    const n = parseInput(nInput.value);
    const p = parseInput(pInput.value);

    // Validation
    if (!Number.isInteger(n) || n < 1 || n > 1000) {
        showError('n must be an integer between 1 and 1000', [nInput]);
        return;
    }

    if (!Number.isFinite(p) || p < 0 || p > 1) {
        showError('p must be between 0 and 1', [pInput]);
        return;
    }

    hideError();

    // Calculate distribution
    const distribution = [];
    let mean = 0;
    let variance = 0;

    for (let k = 0; k <= n; k++) {
        const prob = binomialPMF(n, k, p);
        distribution.push({ k, prob });
        mean += k * prob;
        variance += (k * k) * prob;
    }

    variance = variance - (mean * mean);
    const stdDev = Math.sqrt(variance);

    // Store results
    binomialResults = {
        n,
        p,
        distribution,
        mean,
        variance,
        stdDev
    };

    // Show results
    showElement('binomial-results');

    // Populate stats (clickable)
    const statsHtml = `
        <div style="display:flex; gap: 2rem; justify-content: center;">
            <div class="quick-stat-item">
                <span class="quick-stat-label">E[X] =</span>
                <span id="bin-mean" class="quick-stat-value interactive-result" data-explain="bin-mean">${formatNum(mean)}</span>
            </div>
            <div class="quick-stat-item">
                <span class="quick-stat-label">Var(X) =</span>
                <span id="bin-var" class="quick-stat-value interactive-result" data-explain="bin-var">${formatNum(variance)}</span>
            </div>
            <div class="quick-stat-item">
                <span class="quick-stat-label">σ<sub>X</sub> =</span>
                <span id="bin-std" class="quick-stat-value interactive-result" data-explain="bin-std">${formatNum(stdDev)}</span>
            </div>
        </div>
    `;
    document.getElementById('binomial-stats').innerHTML = statsHtml;

    // Populate histogram
    let histHtml = '';
    const maxProb = Math.max(...distribution.map(d => d.prob));

    distribution.forEach(({ k, prob }) => {
        const heightPct = maxProb > 0 ? (prob / maxProb) * 100 : 0;
        histHtml += `
            <div class="hist-bar-group" style="${n > 20 ? 'flex: 1; min-width: 20px;' : 'width: 40px;'}">
                <div class="hist-bar" style="height: ${heightPct}%; cursor: pointer;" 
                     data-prob="${formatNum(prob)}"
                     data-explain="binomial-${k}"></div>
                <div class="hist-label">${k}</div>
            </div>
        `;
    });
    document.getElementById('binomial-histogram').innerHTML = histHtml;

    // Populate table
    let tableHtml = '<table class="results-table"><thead><tr><th>k (Successes)</th><th>P(X = k)</th><th class="cumulative-cell">P(X ≤ k)</th></tr></thead><tbody>';

    let cumulative = 0;
    distribution.forEach(({ k, prob }) => {
        cumulative += prob;
        tableHtml += `<tr>
            <td>${k}</td>
            <td>
                <span class="interactive-result" data-explain="binomial-${k}">${formatNum(prob)}</span>
            </td>
            <td class="cumulative-cell">${formatNum(cumulative)}</td>
        </tr>`;
    });

    tableHtml += '</tbody></table>';
    document.getElementById('binomial-table').innerHTML = tableHtml;
}

// =================== GEOMETRIC DISTRIBUTION CALCULATOR ===================
function calculateGeometric() {
    const pInput = document.getElementById('geo-p');
    const p = parseInput(pInput.value);

    // Validation
    if (!Number.isFinite(p) || p <= 0 || p > 1) {
        showError('p must be between 0 and 1', [pInput]);
        return;
    }

    hideError();

    // Calculate distribution
    const distribution = [];
    let k = 1;
    let cumulative = 0;

    // Dynamic limit: mean (1/p) + 4 standard deviations, capped at 150 for performance
    const geoMean = 1 / p;
    const geoStdDev = Math.sqrt((1 - p) / (p * p));
    const limit = Math.min(Math.ceil(geoMean + 4 * geoStdDev) + 2, 150);

    // Loop until probability is very small or we hit the dynamic limit
    while (k <= limit) {
        const prob = Math.pow(1 - p, k - 1) * p;

        // Stop if probability becomes negligible (deep in the tail)
        if (prob < 0.00001 && k > geoMean) {
            break;
        }

        distribution.push({ k, prob });
        cumulative += prob;
        k++;
    }

    // Calculate statistics
    const mean = 1 / p;
    const variance = (1 - p) / (p * p);
    const stdDev = Math.sqrt(variance);

    // Store results
    geometricResults = {
        p,
        distribution,
        mean,
        variance,
        stdDev
    };

    // Show results
    showElement('geo-results');

    // Populate stats (clickable)
    const statsHtml = `
        <div style="display:flex; gap: 2rem; justify-content: center;">
            <div class="quick-stat-item">
                <span class="quick-stat-label">E[X] =</span>
                <span id="geo-mean" class="quick-stat-value interactive-result" data-explain="geo-mean">${formatNum(mean)}</span>
            </div>
            <div class="quick-stat-item">
                <span class="quick-stat-label">Var(X) =</span>
                <span id="geo-var" class="quick-stat-value interactive-result" data-explain="geo-var">${formatNum(variance)}</span>
            </div>
            <div class="quick-stat-item">
                <span class="quick-stat-label">σ<sub>X</sub> =</span>
                <span id="geo-std" class="quick-stat-value interactive-result" data-explain="geo-std">${formatNum(stdDev)}</span>
            </div>
        </div>
    `;
    document.getElementById('geo-stats').innerHTML = statsHtml;

    // Populate histogram
    let histHtml = '';
    const maxProb = Math.max(...distribution.map(d => d.prob));

    distribution.forEach(({ k, prob }) => {
        const heightPct = maxProb > 0 ? (prob / maxProb) * 100 : 0;
        histHtml += `
            <div class="hist-bar-group" style="${distribution.length > 20 ? 'flex: 1; min-width: 20px;' : 'width: 40px;'}">
                <div class="hist-bar" style="height: ${heightPct}%; cursor: pointer;" 
                     data-prob="${formatNum(prob)}"
                     data-explain="geometric-${k}"></div>
                <div class="hist-label">${k}</div>
            </div>
        `;
    });
    document.getElementById('geo-chart').innerHTML = histHtml;

    // Populate table
    let tableHtml = '<table class="results-table"><thead><tr><th>k (Trial)</th><th>P(X = k)</th><th class="cumulative-cell">P(X ≤ k)</th></tr></thead><tbody>';

    cumulative = 0;
    distribution.forEach(({ k, prob }) => {
        cumulative += prob;
        tableHtml += `<tr>
            <td>${k}</td>
            <td>
                <span class="interactive-result" data-explain="geometric-${k}">${formatNum(prob)}</span>
            </td>
            <td class="cumulative-cell">${formatNum(cumulative)}</td>
        </tr>`;
    });

    tableHtml += '</tbody></table>';
    document.getElementById('geo-table').innerHTML = tableHtml;
}

// =================== POISSON CALCULATOR ===================
// =================== BERNOULLI CALCULATOR ===================
function calculateBernoulli() {
    const pInput = document.getElementById('bernoulli-p');
    const p = parseInput(pInput.value);

    if (!Number.isFinite(p) || p < 0 || p > 1) {
        showError('p must be between 0 and 1', [pInput]);
        return;
    }

    hideError();

    // Stats
    const mean = p;
    const variance = p * (1 - p);
    const stdDev = Math.sqrt(variance);

    bernoulliResults = { p, mean, variance, stdDev };

    showElement('bernoulli-results');

    // Stats
    const statsHtml = `
            <div style="display:flex; gap: 2rem; justify-content: center;">
                <div class="quick-stat-item">
                    <span class="quick-stat-label">E[X] =</span>
                    <span class="quick-stat-value interactive-result" data-explain="bern-mean">${formatNum(mean)}</span>
                </div>
                <div class="quick-stat-item">
                    <span class="quick-stat-label">Var(X) =</span>
                    <span class="quick-stat-value interactive-result" data-explain="bern-var">${formatNum(variance)}</span>
                </div>
                <div class="quick-stat-item">
                    <span class="quick-stat-label">σ<sub>X</sub> =</span>
                    <span class="quick-stat-value">${formatNum(stdDev)}</span>
                </div>
            </div>
        `;
    document.getElementById('bernoulli-stats').innerHTML = statsHtml;

    // Histogram (Simple 2 bars: 0 and 1)
    let histHtml = '';
    const prob0 = 1 - p;
    const prob1 = p;
    const maxProb = Math.max(prob0, prob1);

    // Bar for 0
    histHtml += `
            <div class="hist-bar-group" style="width: 50px;">
                <div class="hist-bar" style="height: ${maxProb > 0 ? (prob0 / maxProb) * 100 : 0}%; cursor: pointer;" data-explain="bernoulli-0" data-prob="${formatNum(prob0)}"></div>
                <div class="hist-label">0</div>
                <div class="hist-val">${formatNum(prob0)}</div>
            </div>
        `;
    // Bar for 1
    histHtml += `
            <div class="hist-bar-group" style="width: 50px;">
                <div class="hist-bar" style="height: ${maxProb > 0 ? (prob1 / maxProb) * 100 : 0}%; cursor: pointer;" data-explain="bernoulli-1" data-prob="${formatNum(prob1)}"></div>
                <div class="hist-label">1</div>
                <div class="hist-val">${formatNum(prob1)}</div>
            </div>
        `;
    document.getElementById('bernoulli-chart').innerHTML = histHtml;

    // Initialize Experiment UI
    updateExperimentUI();
}

// =================== BERNOULLI EXPERIMENT ===================
let experimentState = {
    total: 0,
    successes: 0
};

function runBernoulliExperiment(flips) {
    if (!bernoulliResults) {
        showError("Please calculate a distribution first.");
        return;
    }

    const p = bernoulliResults.p;

    for (let i = 0; i < flips; i++) {
        experimentState.total++;
        if (Math.random() < p) {
            experimentState.successes++;
        }
    }

    updateExperimentUI();
}

function resetBernoulliExperiment() {
    experimentState = { total: 0, successes: 0 };
    updateExperimentUI();
}

function updateExperimentUI() {
    // 1. Update text stats
    document.getElementById('exp-total').innerText = experimentState.total;
    document.getElementById('exp-heads').innerText = experimentState.successes;

    const expProb = experimentState.total > 0 ? experimentState.successes / experimentState.total : 0;
    document.getElementById('exp-prob').innerText = formatNum(expProb);

    // 2. Update visual bar
    const theoryP = bernoulliResults ? bernoulliResults.p : 0.5;
    document.getElementById('theory-p-label').innerText = theoryP;

    // Bar width represents Exp P (0 to 100%)
    const barWidth = expProb * 100;
    document.getElementById('exp-bar').style.width = `${barWidth}%`;

    // Marker position represents Theory P (0 to 100%)
    const markerPos = theoryP * 100;
    document.getElementById('theory-marker').style.left = `${markerPos}%`;
}

// =================== POISSON CALCULATOR ===================
function calculatePoisson() {
    const lambdaInput = document.getElementById('poisson-lambda');
    const lambda = parseInput(lambdaInput.value);

    // Validation
    if (!Number.isFinite(lambda) || lambda <= 0) {
        showError('Lambda (λ) must be a positive number.', [lambdaInput]);
        return;
    }
    if (lambda > 100) {
        showError('Lambda is too large for this visualization (Max 100).', [lambdaInput]);
        return;
    }

    hideError();

    // Calculate Distribution
    // We calculate up to a point where probability becomes negligible 
    // usually around λ + 4*sqrt(λ) is a safe upper bound for visualization
    const limit = Math.ceil(lambda + 4 * Math.sqrt(lambda)) + 2;
    const distribution = [];
    let cumulative = 0;

    for (let k = 0; k < limit; k++) {
        // Formula: (e^-λ * λ^k) / k!
        const prob = (Math.exp(-lambda) * Math.pow(lambda, k)) / factorial(k);

        // Stop if prob is extremely tiny and we are past the mean
        if (prob < 0.0000001 && k > lambda) break;

        distribution.push({ k, prob });
        cumulative += prob;
    }

    // Statistics (Mean and Variance are both λ for Poisson)
    const mean = lambda;
    const variance = lambda;
    const stdDev = Math.sqrt(lambda);

    // Store Results
    poissonResults = { lambda, distribution, mean, variance, stdDev };

    // Show Results
    showElement('poisson-results');

    // 1. Populate Stats
    const statsHtml = `
            <div style="display:flex; gap: 2rem; justify-content: center;">
                <div class="quick-stat-item">
                    <span class="quick-stat-label">E[X] =</span>
                    <span class="quick-stat-value interactive-result" data-explain="poi-mean">${formatNum(mean)}</span>
                </div>
                <div class="quick-stat-item">
                    <span class="quick-stat-label">Var(X) =</span>
                    <span class="quick-stat-value interactive-result" data-explain="poi-var">${formatNum(variance)}</span>
                </div>
                <div class="quick-stat-item">
                    <span class="quick-stat-label">σ<sub>X</sub> =</span>
                    <span class="quick-stat-value interactive-result" data-explain="poi-std">${formatNum(stdDev)}</span>
                </div>
            </div>
        `;
    document.getElementById('poisson-stats').innerHTML = statsHtml;

    // 2. Populate Histogram
    let histHtml = '';
    const maxProb = Math.max(...distribution.map(d => d.prob));

    distribution.forEach(({ k, prob }) => {
        const heightPct = maxProb > 0 ? (prob / maxProb) * 100 : 0;
        histHtml += `
                <div class="hist-bar-group" style="width: 40px;">
                    <div class="hist-bar" style="height: ${heightPct}%; cursor: pointer;" 
                         data-prob="${formatNum(prob)}"
                         data-explain="poisson-${k}"></div>
                    <div class="hist-label">${k}</div>
                </div>
            `;
    });
    document.getElementById('poisson-chart').innerHTML = histHtml;

    // 3. Populate Table
    let tableHtml = '<table class="results-table"><thead><tr><th>k (Events)</th><th>P(X = k)</th><th class="cumulative-cell">P(X ≤ k)</th></tr></thead><tbody>';

    let runningSum = 0;
    distribution.forEach(({ k, prob }) => {
        runningSum += prob;
        tableHtml += `
                <tr>
                    <td>${k}</td>
                    <td>
                        <span class="interactive-result" data-explain="poisson-${k}">${formatNum(prob)}</span>
                    </td>
                    <td class="cumulative-cell">${formatNum(runningSum)}</td>
                </tr>`;
    });
    tableHtml += '</tbody></table>';
    document.getElementById('poisson-table').innerHTML = tableHtml;
}

// =================== EVENT LISTENERS ===================
document.addEventListener('DOMContentLoaded', () => {
    document.addEventListener('click', event => {
        const explainTarget = event.target.closest('[data-explain]');
        if (explainTarget) {
            explain(explainTarget.dataset.explain);
            return;
        }

        const collapsibleTarget = event.target.closest('[data-toggle-collapsible]');
        if (collapsibleTarget) {
            toggleCollapsible(collapsibleTarget);
        }
    });

    // 1. Attach Sidebar Listeners (with preventDefault for anchor tags)
    document.getElementById('nav-joint')?.addEventListener('click', (e) => { e.preventDefault(); switchApp('joint'); });
    document.getElementById('nav-bernoulli')?.addEventListener('click', (e) => { e.preventDefault(); switchApp('bernoulli'); });
    document.getElementById('nav-poisson')?.addEventListener('click', (e) => { e.preventDefault(); switchApp('poisson'); });
    document.getElementById('nav-binomial')?.addEventListener('click', (e) => { e.preventDefault(); switchApp('binomial'); });
    document.getElementById('nav-geometric')?.addEventListener('click', (e) => { e.preventDefault(); switchApp('geometric'); });

    // 2. Attach Action Buttons
    document.getElementById('generate-btn')?.addEventListener('click', generateGrid);
    const randomBtn = document.getElementById('random-btn');
    if (randomBtn) randomBtn.addEventListener('click', randomizeGrid);
    document.getElementById('history-btn')?.addEventListener('click', showHistoryModal);

    // Calculate Buttons with Error Handling
    document.getElementById('calculate-btn')?.addEventListener('click', () => {
        try { calculateResults(); } catch (e) { showError(e.message); }
    });
    document.getElementById('btn-calc-bernoulli')?.addEventListener('click', () => {
        try { calculateBernoulli(); } catch (e) { showError(e.message); }
    });
    document.getElementById('btn-calc-poisson')?.addEventListener('click', () => {
        try { calculatePoisson(); } catch (e) { showError(e.message); }
    });
    document.getElementById('binomial-calculate-btn')?.addEventListener('click', () => {
        try { calculateBinomial(); } catch (e) { showError(e.message); }
    });
    document.getElementById('btn-calc-geometric')?.addEventListener('click', () => {
        try { calculateGeometric(); } catch (e) { showError(e.message); }
    });

    // 3. Initialize Grid Helpers
    const gridContainer = document.getElementById('grid-container');
    if (gridContainer) {
        gridContainer.innerHTML = `
        <div style="width: 100%; white-space: normal; text-align: center; padding: 2rem; color: #7f8c8d; background: #f8f9fa; border-radius: 8px; border: 2px dashed #bdc3c7;">
            Please define dimensions above and click <strong>Generate</strong> to start.
        </div>
    `;
    }

    // ===============================================
    // 2. ROUTER: HASH REMOVER & URL LOADER
    // ===============================================

    // Check if the URL has a nasty hash (e.g. /#/binomial)
    if (window.location.hash) {
        // Grab the part after the hash
        let cleanPath = window.location.hash.replace('#', '');
        if (cleanPath.startsWith('/')) cleanPath = cleanPath.substring(1); // Remove leading slash if any

        // Remove the hash from the browser URL bar immediately (without reloading)
        window.history.replaceState(null, '', '/' + cleanPath);

        // Load the correct app
        const appID = getAppFromPath(cleanPath);
        switchApp(appID);
    }
    // Otherwise, check for a clean path (e.g. /binomial)
    else {
        const path = window.location.pathname.replace('/', '');
        const appID = getAppFromPath(path);
        switchApp(appID);
    }
    // ===============================================
    // SMART EDUCATIONAL GUIDES
    // ===============================================

    // Toggle function for show/hide
    window.toggleSmartGuide = function (guideType) {
        const body = document.getElementById(`${guideType}-guide-body`);
        const toggle = document.getElementById(`${guideType}-guide-toggle`);
        if (body && toggle) {
            if (body.classList.contains('hidden')) {
                body.classList.remove('hidden');
                toggle.textContent = 'Hide Guide';
            } else {
                body.classList.add('hidden');
                toggle.textContent = 'Show Guide';
            }
        }
    };

    // Binomial Guide - Dynamic Updates
    const binomialNInput = document.getElementById('binomial-n');
    const binomialPInput = document.getElementById('binomial-p');

    function updateBinomialGuide() {
        const dynamicContainer = document.getElementById('binomial-dynamic-text');
        if (!dynamicContainer) return;

        const nVal = parseInput(binomialNInput?.value);
        const pVal = parseInput(binomialPInput?.value);

        // State 1: Inputs are empty or invalid
        if (!Number.isInteger(nVal) || nVal < 1 || nVal > 1000
            || !Number.isFinite(pVal) || pVal < 0 || pVal > 1
            || binomialNInput.value === '' || binomialPInput.value === '') {
            dynamicContainer.innerHTML = '<p>To use this tool simply enter the number of trials (n) and the probability of success (p). For example if you were flipping a coin 10 times you would enter n=10 and p=0.5. The calculator will then map out the probability for getting exactly 1 head, 2 heads, all the way up to 10 heads.</p>';
            return;
        }

        // State 2: Inputs present
        const expectedValue = (nVal * pVal).toFixed(2);
        const percentage = (pVal * 100).toFixed(1);

        // Remove trailing zeros for cleaner display
        const cleanEV = parseFloat(expectedValue);
        const cleanPercent = parseFloat(percentage);

        dynamicContainer.innerHTML = `
            <p>Based on your inputs you are modeling a scenario with <span class="dynamic-value">${nVal}</span> distinct trials. With a probability of <span class="dynamic-value">${pVal}</span>, you are assuming that each individual trial has a <span class="dynamic-value">${cleanPercent}%</span> chance of success.</p>
            <p>Mathematically this means the "Expected Value" (or average outcome) for your scenario is roughly <span class="dynamic-value">${cleanEV}</span> successes. This tool helps you see the spread around that average. For example getting exactly <span class="dynamic-value">${nVal}</span> successes is usually very rare unless your probability is near 100%.</p>
        `;
    }

    binomialNInput?.addEventListener('input', updateBinomialGuide);
    binomialPInput?.addEventListener('input', updateBinomialGuide);

    // Poisson Guide - Dynamic Updates
    const poissonLambdaInput = document.getElementById('poisson-lambda');

    function updatePoissonGuide() {
        const dynamicContainer = document.getElementById('poisson-dynamic-text');
        if (!dynamicContainer) return;

        const lambda = parseInput(poissonLambdaInput?.value);

        // State 1: Lambda is empty or invalid
        if (!Number.isFinite(lambda) || poissonLambdaInput.value === '' || lambda <= 0 || lambda > 100) {
            dynamicContainer.innerHTML = '<p>To start simply enter your expected rate (λ). This represents the average number of events you expect to see in your specific time interval. The calculator will then generate the full probability curve showing you how likely it is to see more or fewer events than your average.</p>';
            return;
        }

        // State 2: Lambda entered
        const eNegLambda = Math.exp(-lambda).toFixed(4);

        dynamicContainer.innerHTML = `
            <p>You entered a rate (λ) of <span class="dynamic-value">${lambda}</span>. This is your "center of gravity." The probability curve will peak around <span class="dynamic-value">${lambda}</span>. A unique property of the Poisson distribution is that the Mean and the Variance are both equal to this number.</p>
            <p>Even with an average of <span class="dynamic-value">${lambda}</span>, there is still a distinct probability of <span class="dynamic-value">${eNegLambda}</span> that zero events occur at all. This baseline often helps me check if my data makes sense.</p>
        `;
    }

    poissonLambdaInput?.addEventListener('input', updatePoissonGuide);

    // Geometric Guide - Dynamic Updates
    const geoPInput = document.getElementById('geo-p');
    // Note: 'geo-k' input does not exist in current UI, so State 3 will not be reachable yet
    const geoKInput = document.getElementById('geo-k');

    function updateGeometricGuide() {
        const dynamicContainer = document.getElementById('geo-dynamic-text');
        if (!dynamicContainer) return;

        const pVal = parseInput(geoPInput?.value);

        // State 1: p is empty or invalid
        if (!Number.isFinite(pVal) || geoPInput.value === '' || pVal <= 0 || pVal > 1) {
            dynamicContainer.innerHTML = '<p>Enter the probability of success (p) to see how long you will have to wait. For example if you have a 20% chance of success (0.2) you would expect to fail quite a few times before succeeding. This calculator will determine the exact odds of that first success happening on the 1st, 2nd, or 10th try.</p>';
            return;
        }

        // Check for State 3 (Target trial 'k')
        const kVal = geoKInput ? parseInput(geoKInput.value) : null;
        if (Number.isInteger(kVal) && kVal > 0) {
            // State 3: k is entered
            dynamicContainer.innerHTML = `<p>You are calculating the probability that the success happens exactly on trial <span class="dynamic-value">${kVal}</span>. Mathematically this means you are calculating the odds of failing exactly <span class="dynamic-value">${kVal - 1}</span> times in a row and then immediately succeeding on the very next attempt.</p>`;
            return;
        }

        // State 2: p is entered (Default)
        const expectedWait = Math.round(1 / pVal);
        dynamicContainer.innerHTML = `<p>With a success probability of <span class="dynamic-value">${pVal}</span>, you should statistically expect to wait about <span class="dynamic-value">${expectedWait}</span> trials to see your first success. This is often called the "Mean Recurrence Time." If you are analyzing a real-world process and it takes longer than <span class="dynamic-value">${expectedWait}</span> trials, your probability estimate might be too high.</p>`;
    }

    geoPInput?.addEventListener('input', updateGeometricGuide);

    // Bernoulli Guide - Dynamic Updates
    const bernoulliPInput = document.getElementById('bernoulli-p');

    function updateBernoulliGuide() {
        const pValRaw = bernoulliPInput?.value;
        const pVal = parseInput(pValRaw);
        const dynamicContainer = document.getElementById('bernoulli-dynamic-content');

        if (!dynamicContainer) return;

        // State 1: Input is empty or invalid
        if (!pValRaw || pValRaw.trim() === '' || !Number.isFinite(pVal)) {
            dynamicContainer.innerHTML = `
                <p>Simply enter the probability of success (p) for your single event. For example if a single fan has a 31.5% chance of watching a movie you would enter 0.315. The calculator will break down the Mean and Variance for this single trial.</p>
            `;
            return;
        }

        // State 2: Valid p entered
        // Calculate variance: p * (1-p)
        const variance = (pVal * (1 - pVal)).toFixed(4);

        dynamicContainer.innerHTML = `
            <p>You have defined a single event with a <span class="dynamic-value">${pVal}</span> chance of success. This means the Expected Value is simply <span class="dynamic-value">${pVal}</span>. However the Variance is often the trickier part to calculate by hand. Based on your input the Variance for this single trial is <span class="dynamic-value">${variance}</span>. If you were to repeat this exact trial 10 times you would simply multiply this Variance by 10 to get the Binomial Variance.</p>
        `;
    }

    bernoulliPInput?.addEventListener('input', updateBernoulliGuide);

    // Joint Guide - Dynamic Updates (3 States)
    let jointCalculationDone = false;

    function updateJointGuide(afterCalculation = false) {
        const jointDynamicText = document.getElementById('joint-dynamic-text');
        if (!jointDynamicText) return;

        // If called after calculation, set flag
        if (afterCalculation) {
            jointCalculationDone = true;
        }

        // STATE 3: After calculation is done
        if (jointCalculationDone && calcResults) {
            jointDynamicText.textContent = 'The results below break down the data into three critical parts. First I calculate the Marginal Distributions which show the probability of X occurring regardless of Y. Second and most importantly I calculate the Covariance. In my software error assignment calculating the covariance was the only way to prove that the errors in the two modules were dependent on each other. If your covariance result is not zero it implies that a linear relationship exists between your two variables.';
            return;
        }

        // Check if grid has been generated
        const gridContainer = document.getElementById('grid-container');
        const probInputs = gridContainer?.querySelectorAll('.prob-input');
        const rowsInput = document.getElementById('rows-input');
        const colsInput = document.getElementById('cols-input');

        // STATE 1: No grid yet
        if (!probInputs || probInputs.length === 0) {
            jointDynamicText.textContent = 'Start by defining your matrix size above. For example in my assignment I had to build a specific grid to map out every combination of errors. If your variables can range from 0 to 2 you would create a 3x3 grid here. Remember that a Joint Probability Mass Function requires you to map every possible pair of outcomes.';
            return;
        }

        // STATE 2: Grid exists, user is entering data
        const rows = parseInput(rowsInput?.value) || 0;
        const cols = parseInput(colsInput?.value) || 0;

        let totalProb = 0;
        probInputs.forEach(input => {
            const val = parseInput(input.value) || 0;
            totalProb += val;
        });

        let sumStatus = '';
        if (totalProb === 0) {
            sumStatus = 'Start filling in your probability values.';
        } else if (Math.abs(totalProb - 1.0) < 0.0001) {
            sumStatus = `Your current sum is <span class="dynamic-value">1.0000</span> which is perfect.`;
        } else if (totalProb < 1.0) {
            sumStatus = `Your current sum is <span class="dynamic-value">${totalProb.toFixed(4)}</span>. If the sum is less than 1.0 it means you are missing a potential outcome.`;
        } else {
            sumStatus = `Your current sum is <span class="dynamic-value">${totalProb.toFixed(4)}</span>. If it is greater than 1.0 your probabilities are impossible.`;
        }

        jointDynamicText.innerHTML = `You are currently building a <span class="dynamic-value">${rows}</span> x <span class="dynamic-value">${cols}</span> Joint Probability table. As you fill in these cells you must ensure that the sum of all probabilities equals exactly 1.0. ${sumStatus}`;
    }

    // Reset jointCalculationDone when grid is regenerated
    window.resetJointGuideState = function () {
        jointCalculationDone = false;
        updateJointGuide();
    };

    // Make updateJointGuide accessible for post-calculation update
    window.updateJointGuideAfterCalc = function () {
        updateJointGuide(true);
    };

    // Attach event listener for Joint Guide updates
    const jointGridContainer = document.getElementById('grid-container');
    if (jointGridContainer) {
        jointGridContainer.addEventListener('input', updateJointGuide);
    }

    // Initialize all guides on load
    updateBinomialGuide();
    updatePoissonGuide();
    updateGeometricGuide();
    updateBernoulliGuide();
    updateJointGuide();
});

// =================== DEVELOPER MODE ===================
// Loads tests only if URL contains ?test=true
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.has('test')) {
    console.warn("🛠️ Developer Mode Active: Loading Test Suite...");
    const testScript = document.createElement('script');
    testScript.src = 'tests.js';
    document.body.appendChild(testScript);
}
