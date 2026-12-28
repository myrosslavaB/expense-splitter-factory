"use strict";

// Placeholder page for slice W-S1. It sends the input unchanged to the engine and shows the
// engine's response unchanged; it performs no calculation of its own.
(function () {
  const example = {
    participants: [1, 2, 3, 4],
    expenses: [
      { payerId: 3, amount: 60, split: { type: "equal", participants: [1, 2] } },
      { payerId: 4, amount: 40, split: { type: "equal", participants: [2] } }
    ],
    settle: true
  };

  const input = document.getElementById("input");
  const status = document.getElementById("status");
  const result = document.getElementById("result");
  const calculate = document.getElementById("calculate");
  const reset = document.getElementById("reset");

  function loadExample() {
    input.value = JSON.stringify(example, null, 2);
  }

  function describeError(text) {
    try {
      const doc = JSON.parse(text);
      if (doc && doc.error && typeof doc.error.code === "string") {
        return "Error " + doc.error.code + ": " + doc.error.message;
      }
    } catch (e) {
      // Not a JSON document; fall through.
    }
    return "The request failed.";
  }

  async function run() {
    calculate.disabled = true;
    status.classList.remove("error");
    status.textContent = "Calculating…";
    try {
      const response = await fetch("/api/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: input.value
      });
      const text = await response.text();
      result.textContent = text;
      if (response.ok) {
        status.textContent = "Calculated by the engine (HTTP " + response.status + ").";
      } else {
        status.classList.add("error");
        status.textContent = describeError(text) + " (HTTP " + response.status + ")";
      }
    } catch (e) {
      status.classList.add("error");
      status.textContent = "Error: the adapter could not be reached.";
      result.textContent = "";
    } finally {
      calculate.disabled = false;
    }
  }

  calculate.addEventListener("click", run);
  reset.addEventListener("click", loadExample);
  loadExample();
})();
