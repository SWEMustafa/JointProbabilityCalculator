const StatSolverTests = {
    
    // ========================================================
    // 1. HELPER ASSERTIONS
    // ========================================================
    assertVal: function(label, actual, expected, tolerance = 0.0001) {
        if (expected === undefined) return true;
        const diff = Math.abs(actual - expected);
        if (diff > tolerance) {
            console.error(`❌ ${label}: Expected ${expected}, Got ${actual}`);
            return false;
        }
        console.log(`✅ ${label}: ${actual}`);
        return true;
    },

    assertArray: function(label, actual, expected, tolerance = 0.0001) {
        if (!expected) return true;
        if (actual.length !== expected.length) {
            console.error(`❌ ${label} Length: Expected ${expected.length}, Got ${actual.length}`);
            return false;
        }
        let passed = true;
        actual.forEach((val, i) => {
            if (Math.abs(val - expected[i]) > tolerance) {
                console.error(`❌ ${label}[${i}]: Expected ${expected[i]}, Got ${val}`);
                passed = false;
            }
        });
        if (passed) console.log(`✅ ${label}: [${actual.map(n=>Number(n.toFixed(4))).join(', ')}] matched.`);
        return passed;
    },

    assertObject: function(label, actual, expected, tolerance = 0.0001) {
        if (!expected) return true;
        let passed = true;
        // Check all expected keys exist in actual
        for (const [key, val] of Object.entries(expected)) {
            if (actual[key] === undefined) {
                console.error(`❌ ${label}: Missing key '${key}'`);
                passed = false;
                continue;
            }
            if (Math.abs(actual[key] - val) > tolerance) {
                console.error(`❌ ${label}['${key}']: Expected ${val}, Got ${actual[key]}`);
                passed = false;
            }
        }
        if (passed) console.log(`✅ ${label}: Verified ${Object.keys(expected).length} keys.`);
        return passed;
    },

    // ========================================================
    // 2. APP TEST RUNNERS
    // ========================================================
    
    // --- JOINT PROBABILITY APP ---
    runJointTest: function(testName, data) {
        console.groupCollapsed(`🧪 Joint App: ${testName}`);
        let passed = true;

        try {
            // Setup
            document.getElementById('rows-input').value = data.inputs.rows;
            document.getElementById('cols-input').value = data.inputs.cols;
            generateGrid();

            // Fill Data
            data.inputs.xVals.forEach((v, i) => {
                const el = document.querySelector(`input.header-input[data-x-index="${i}"]`);
                if (el) el.value = v;
            });
            data.inputs.yVals.forEach((v, i) => {
                const el = document.querySelector(`input.header-input[data-y-index="${i}"]`);
                if (el) el.value = v;
            });
            data.inputs.probs.forEach((row, r) => {
                row.forEach((v, c) => {
                    const el = document.querySelector(`input.prob-input[data-row="${r}"][data-col="${c}"]`);
                    if (el) el.value = v;
                });
            });

            // Execute
            calculateResults(true, false); // silent, no history
            const r = calcResults;
            if (!r) throw new Error("No results generated");

            // Verify
            const e = data.expect;
            
            // Basic Stats
            passed &= this.assertVal("E[X]", r.expectationX, e.meanX);
            passed &= this.assertVal("Var(X)", r.varianceX, e.varX);
            passed &= this.assertVal("SD(X)", r.stdDevX, e.stdX);
            passed &= this.assertVal("E[Y]", r.expectationY, e.meanY);
            passed &= this.assertVal("Var(Y)", r.varianceY, e.varY);
            passed &= this.assertVal("SD(Y)", r.stdDevY, e.stdY);
            passed &= this.assertVal("Covariance", r.covariance, e.cov);
            passed &= this.assertVal("Correlation", r.correlation, e.corr);

            // Advanced Data Structures
            passed &= this.assertArray("Marginal X", r.marginalX, e.marginalX);
            passed &= this.assertArray("Marginal Y", r.marginalY, e.marginalY);
            
            // Check Independence (Boolean)
            if (e.isIndependent !== undefined) {
                if (r.isIndependent !== e.isIndependent) {
                    console.error(`❌ Independence: Expected ${e.isIndependent}, Got ${r.isIndependent}`);
                    passed = false;
                } else {
                    console.log(`✅ Independence: ${r.isIndependent}`);
                }
            }

            // Check Distribution of Sum (Z)
            passed &= this.assertObject("Sum Dist (Z)", r.sumDistribution, e.sumDist);

        } catch (err) {
            console.error("💥 CRASH:", err);
            passed = false;
        }
        console.groupEnd();
        return passed;
    },

    // --- FUTURE APPS (Placeholders) ---
    runBinomialTest: function(testName, data) {
        // Will implement once Binomial App is built
        console.log(`⚠️ Skipping Binomial Test: ${testName} (Not implemented yet)`);
        return true; 
    },
    
    runBernoulliTest: function(testName, data) { return true; },
    runGeometricTest: function(testName, data) { return true; },
    runPoissonTest: function(testName, data) { return true; },

    // ========================================================
    // 3. TEST CASES
    // ========================================================
    jointTestCases: [
        {
            name: "Basic 2x2 (Regression Check)",
            inputs: {
                rows: 2, cols: 2,
                xVals: [0, 1],
                yVals: [0, 1],
                probs: [[0.2, 0.2], [0.1, 0.5]]
            },
            expect: { meanX: 0.6, marginalX: [0.4, 0.6] }
        },
        {
            name: "Complex 4x2 (Full Data Check)",
            inputs: {
                rows: 4, cols: 2,
                xVals: [0, 1, 2, 3],
                yVals: [0, 1],
                probs: [[0.2, 0.2], [0.2, 0.1], [0.05, 0.1], [0.05, 0.1]]
            },
            expect: {
                // Basic Stats
                meanX: 1.05, varX: 1.1475, stdX: 1.0712,
                meanY: 0.5, varY: 0.25, stdY: 0.5,
                cov: 0.075, corr: 0.14,
                
                // NEW: Advanced Checks
                marginalX: [0.4, 0.3, 0.15, 0.15],
                marginalY: [0.5, 0.5],
                isIndependent: false,
                sumDist: {
                    "0": 0.2,   // P(Z=0)
                    "1": 0.4,   // P(Z=1) = 0.2 + 0.2
                    "2": 0.15,  // P(Z=2) = 0.1 + 0.05
                    "3": 0.15,  // P(Z=3) = 0.05 + 0.1
                    "4": 0.1    // P(Z=4) = 0.1
                }
            }
        },

        // --- NEW TESTS (STRESS & EDGE CASES) ---

        // 1. Perfect Independence (Uniform)
        {
            name: "Perfect Independence (Uniform 2x2)",
            inputs: {
                rows: 2, cols: 2,
                xVals: [10, 20],
                yVals: [5, 15],
                probs: [[0.25, 0.25], [0.25, 0.25]]
            },
            expect: { cov: 0, corr: 0, meanX: 15, meanY: 10, isIndependent: true }
        },

        // 2. Perfect Positive Dependence (Identity)
        {
            name: "Perfect Positive Correlation (Diagonal)",
            inputs: {
                rows: 3, cols: 3,
                xVals: [1, 2, 3],
                yVals: [1, 2, 3],
                probs: [
                    [0.3333, 0, 0],
                    [0, 0.3333, 0],
                    [0, 0, 0.3334]
                ]
            },
            expect: { corr: 1.0, cov: 0.6667, isIndependent: false }
        },

        // 3. Perfect Negative Correlation (FIXED)
        {
            name: "Perfect Negative Correlation (Anti-Diagonal)",
            inputs: {
                rows: 2, cols: 2,
                xVals: [0, 1],
                yVals: [1, 0], 
                probs: [
                    [0.5, 0], // X=0 pairs with Y=1 (Col 0)
                    [0, 0.5]  // X=1 pairs with Y=0 (Col 1)
                ]
            },
            expect: { corr: -1.0, meanX: 0.5, meanY: 0.5, isIndependent: false }
        },

        // 4. Zero Variance X (Constant Variable)
        {
            name: "Constant X (Zero Variance)",
            inputs: {
                rows: 2, cols: 2,
                xVals: [5, 5],
                yVals: [1, 2],
                probs: [[0.5, 0], [0, 0.5]]
            },
            expect: { varX: 0, meanX: 5, corr: 0 } 
        },

        // 5. Floating Point Stress (1/3)
        {
            name: "Floating Point Precision (1/3s)",
            inputs: {
                rows: 2, cols: 2,
                xVals: [0, 1],
                yVals: [0, 1],
                probs: [[0.33333333, 0], [0, 0.66666667]]
            },
            expect: { meanX: 0.6667, marginalX: [0.3333, 0.6667] }
        },

        // 6. The "L" Shape (FIXED Expectation)
        {
            name: "Sparse 'L' Distribution",
            inputs: {
                rows: 3, cols: 3,
                xVals: [0, 1, 2],
                yVals: [0, 1, 2],
                probs: [
                    [0.4, 0.1, 0.1], 
                    [0.2, 0, 0], 
                    [0.2, 0, 0]
                ]
            },
            expect: { meanX: 0.6, meanY: 0.3 }
        },

        // 7. Large Numbers (Overflow Check)
        {
            name: "Large Integers (Millions)",
            inputs: {
                rows: 2, cols: 2,
                xVals: [1000000, 2000000],
                yVals: [10, 20],
                probs: [[0.5, 0], [0, 0.5]]
            },
            expect: { meanX: 1500000, meanY: 15 }
        },

        // 8. Tiny Probabilities (Underflow Check)
        {
            name: "Tiny Probabilities",
            inputs: {
                rows: 2, cols: 2,
                xVals: [1, 2],
                yVals: [1, 2],
                probs: [[0.0001, 0.0001], [0.0001, 0.9997]]
            },
            expect: { marginalX: [0.0002, 0.9998] }
        },

        // 9. Symmetric Distribution
        {
            name: "Symmetric Matrix",
            inputs: {
                rows: 2, cols: 2,
                xVals: [1, 2],
                yVals: [1, 2],
                probs: [[0.1, 0.4], [0.4, 0.1]]
            },
            expect: { meanX: 1.5, meanY: 1.5, varX: 0.25, varY: 0.25 }
        },

        // 10. Disjoint Events (Mutually Exclusive)
        {
            name: "Disjoint Clusters",
            inputs: {
                rows: 2, cols: 2,
                xVals: [0, 100],
                yVals: [0, 100],
                probs: [[0.5, 0], [0, 0.5]]
            },
            expect: { meanX: 50, varX: 2500, corr: 1.0 }
        },

        // 11. "Almost" Independent (Sensitivity Test)
        {
            name: "Near-Independence (Sensitivity)",
            inputs: {
                rows: 2, cols: 2,
                xVals: [0, 1],
                yVals: [0, 1],
                probs: [[0.26, 0.24], [0.24, 0.26]]
            },
            expect: { cov: 0.01, corr: 0.04, isIndependent: false }
        },

        // 12. Negative X and Y Values
        {
            name: "Negative Coordinates",
            inputs: {
                rows: 2, cols: 2,
                xVals: [-10, -5],
                yVals: [-2, -1],
                probs: [[0.5, 0], [0, 0.5]]
            },
            expect: { meanX: -7.5, meanY: -1.5 }
        },

        // 13. Max Grid Size (10x2 Stretched)
        {
            name: "Tall Grid (5x2)",
            inputs: {
                rows: 5, cols: 2,
                xVals: [1, 2, 3, 4, 5],
                yVals: [0, 1],
                probs: [
                    [0.2, 0], [0.2, 0], [0.2, 0], [0.2, 0], [0.2, 0]
                ]
            },
            expect: { meanY: 0, varY: 0 }
        },

        // 14. High Variance vs Low Variance
        {
            name: "Variance Contrast",
            inputs: {
                rows: 2, cols: 2,
                xVals: [0, 100],
                yVals: [49, 51],
                probs: [[0.5, 0], [0, 0.5]]
            },
            expect: { stdX: 50, stdY: 1 }
        },

        // 15. The "Null" Test (All Zeros except one)
        {
            name: "Deterministic (Single Cell)",
            inputs: {
                rows: 2, cols: 2,
                xVals: [1, 2],
                yVals: [3, 4],
                probs: [[0, 0], [0, 1.0]]
            },
            expect: { meanX: 2, meanY: 4, varX: 0, varY: 0 }
        },

        // 16. Fraction Input Test (3x3)
        {
            name: "Fraction Input Test (3x3)",
            inputs: {
                rows: 3, cols: 3,
                xVals: [1, 2, 3],
                yVals: [10, 20, 30],
                probs: [
                    ["1/9", "1/9", "1/9"],
                    ["1/9", "1/9", "1/9"],
                    ["1/9", "1/9", "1/9"]
                ]
            },
            expect: { meanX: 2, meanY: 20 }
        }
    ],

    // --- FUTURE APPS (Placeholders) ---
    runBinomialTest: function(testName, data) {
        console.log(`⚠️ Skipping Binomial Test: ${testName} (Not implemented yet)`);
        return true; 
    },
    
    runBernoulliTest: function(testName, data) { return true; },
    runGeometricTest: function(testName, data) { return true; },
    runPoissonTest: function(testName, data) { return true; },

    // ========================================================
    // 4. MAIN EXECUTOR
    // ========================================================
    runAll: function() {
        console.clear();
        console.log("%c━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━", "color: #3498db; font-weight: bold;");
        console.log("%c    StatSolver System Diagnostics", "color: #3498db; font-size: 16px; font-weight: bold;");
        console.log("%c━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━", "color: #3498db; font-weight: bold;");
        console.log("");
        
        let passedCount = 0;
        let totalCount = 0;

        // Run Joint Tests
        this.jointTestCases.forEach(t => {
            totalCount++;
            if (this.runJointTest(t.name, t)) passedCount++;
        });

        // Run Future Tests (Currently empty)
        // this.binomialTestCases.forEach(...)

        console.log("");
        if (passedCount === totalCount) {
            console.log(`%c🎉 ALL ${totalCount} TESTS PASSED`, "color: green; font-weight: bold; font-size: 16px;");
        } else {
            console.log(`%c⚠️ ${totalCount - passedCount}/${totalCount} TESTS FAILED`, "color: red; font-weight: bold; font-size: 16px;");
        }
        console.log("%c━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━", "color: #3498db; font-weight: bold;");
    }
};

// Auto-run
StatSolverTests.runAll();
