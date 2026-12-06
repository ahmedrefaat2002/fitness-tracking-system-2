const storageKey = "fitnessTrackerData";
const today = toDateKey(new Date());
const statusMessage = document.getElementById("appStatus");
const workoutForm = document.getElementById("workoutForm");
const mealForm = document.getElementById("mealForm");
const goalsForm = document.getElementById("goalsForm");
const weightForm = document.getElementById("weightForm");
const progressDate = document.getElementById("progressDate");
const chartCanvas = document.getElementById("weeklyChart");
const exerciseTypes = new Set(["Cardio", "Strength", "Flexibility", "Sports", "Other"]);

const defaultGoals = {
    activityMinutes: 30,
    caloriesBurned: 300,
    foodCalories: 2000,
    proteinGrams: 100,
    weeklyWorkouts: 4,
    weightTargetKg: null
};

function toDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function isValidDateKey(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00`);
    return !Number.isNaN(date.getTime()) && toDateKey(date) === value;
}

function isValidWorkout(entry) {
    return entry &&
        typeof entry.id === "string" &&
        typeof entry.name === "string" &&
        isValidDateKey(entry.date) &&
        Number.isFinite(entry.duration) &&
        entry.duration > 0 &&
        Number.isFinite(entry.calories) &&
        entry.calories >= 0 &&
        Number.isFinite(entry.createdAt) &&
        (entry.exerciseType === undefined || exerciseTypes.has(entry.exerciseType));
}

function isValidMeal(entry) {
    return entry &&
        typeof entry.id === "string" &&
        typeof entry.name === "string" &&
        typeof entry.mealType === "string" &&
        isValidDateKey(entry.date) &&
        Number.isFinite(entry.calories) &&
        entry.calories >= 0 &&
        Number.isFinite(entry.protein) &&
        entry.protein >= 0 &&
        Number.isFinite(entry.createdAt);
}

function isValidWeightLog(entry) {
    return entry &&
        typeof entry.id === "string" &&
        isValidDateKey(entry.date) &&
        Number.isFinite(entry.weightKg) &&
        entry.weightKg > 0 &&
        Number.isFinite(entry.createdAt);
}

function announce(message, isError) {
    statusMessage.textContent = message;
    statusMessage.classList.toggle("is-error", Boolean(isError));
}

function readSavedData() {
    try {
        const saved = localStorage.getItem(storageKey);

        if (!saved) {
            return {
                workouts: [],
                meals: [],
                weightLogs: [],
                goals: { ...defaultGoals }
            };
        }

        const data = JSON.parse(saved);
        const workoutsAreValid = data &&
            Array.isArray(data.workouts) &&
            data.workouts.every(isValidWorkout);
        const mealsAreValid = data &&
            Array.isArray(data.meals) &&
            data.meals.every(isValidMeal);
        const weightLogs = data && data.weightLogs === undefined ? [] : data && data.weightLogs;

        if (
            !workoutsAreValid ||
            !mealsAreValid ||
            !Array.isArray(weightLogs) ||
            !weightLogs.every(isValidWeightLog)
        ) {
            throw new Error("Saved fitness data has an unexpected format.");
        }

        const goals = {
            ...defaultGoals,
            ...(data.goals || {})
        };
        const numericGoals = [
            goals.activityMinutes,
            goals.caloriesBurned,
            goals.foodCalories,
            goals.proteinGrams,
            goals.weeklyWorkouts
        ];
        const validWeightTarget = goals.weightTargetKg === null ||
            (Number.isFinite(goals.weightTargetKg) && goals.weightTargetKg > 0);

        if (!numericGoals.every((goal) => Number.isFinite(goal) && goal > 0) || !validWeightTarget) {
            throw new Error("Saved fitness goals have an unexpected format.");
        }

        return {
            workouts: data.workouts.map((entry) => ({
                ...entry,
                exerciseType: entry.exerciseType || "Other"
            })),
            meals: data.meals,
            weightLogs,
            goals
        };
    } catch (error) {
        console.error("Could not load saved fitness data.", error);
        announce("Saved data could not be loaded. New entries will start a fresh log.", true);
        return {
            workouts: [],
            meals: [],
            weightLogs: [],
            goals: { ...defaultGoals }
        };
    }
}

const savedData = readSavedData();
let workouts = savedData.workouts;
let meals = savedData.meals;
let weightLogs = savedData.weightLogs;
let goals = savedData.goals;
let weeklyChart = null;
let editingWorkoutId = null;

function saveData() {
    try {
        localStorage.setItem(storageKey, JSON.stringify({ workouts, meals, weightLogs, goals }));
        return true;
    } catch (error) {
        console.error("Could not save fitness data in this browser.", error);
        announce("Your changes are shown, but could not be saved in this browser.", true);
        return false;
    }
}

function createId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function formatNumber(value) {
    return new Intl.NumberFormat().format(value);
}

function formatDate(value) {
    return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric"
    });
}

function getWeekDateKeys(dateKey) {
    const selectedDate = new Date(`${dateKey}T00:00:00`);
    const monday = new Date(selectedDate);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

    return Array.from({ length: 7 }, (_, index) => {
        const date = new Date(monday);
        date.setDate(monday.getDate() + index);
        return toDateKey(date);
    });
}

function renderList(list, entries, describeEntry, options) {
    list.textContent = "";
    const recentEntries = entries
        .slice()
        .sort((first, second) => second.createdAt - first.createdAt)
        .slice(0, options.limit || 8);

    if (recentEntries.length === 0) {
        const emptyItem = document.createElement("li");
        emptyItem.className = "empty-state";
        emptyItem.textContent = options.emptyText || "No entries yet. Add one above to get started.";
        list.appendChild(emptyItem);
        return;
    }

    recentEntries.forEach((entry) => {
        const item = document.createElement("li");
        item.className = "entry-item";

        const details = document.createElement("div");
        details.className = "entry-details";

        const name = document.createElement("strong");
        name.textContent = options.getTitle ? options.getTitle(entry) : entry.name;

        const summary = document.createElement("span");
        summary.textContent = describeEntry(entry);

        details.append(name, summary);
        item.appendChild(details);

        if (options.editable || options.removable) {
            const actions = document.createElement("div");
            actions.className = "entry-actions";

            if (options.editable) {
                const editButton = document.createElement("button");
                editButton.type = "button";
                editButton.className = "edit-entry";
                editButton.dataset.edit = entry.id;
                editButton.setAttribute("aria-label", `Edit ${entry.name}`);
                editButton.textContent = "Edit";
                actions.appendChild(editButton);
            }

            if (options.removable) {
                const removeButton = document.createElement("button");
                removeButton.type = "button";
                removeButton.className = "remove-entry";
                removeButton.dataset.remove = entry.id;
                removeButton.setAttribute("aria-label", `Delete ${entry.name || "weight entry"}`);
                removeButton.textContent = "Delete";
                actions.appendChild(removeButton);
            }

            item.appendChild(actions);
        }

        list.appendChild(item);
    });
}

function updateGoalProgress(name, current, target, unit) {
    const percentage = Math.min(Math.round((current / target) * 100), 100);
    const bar = document.getElementById(`${name}GoalBar`);
    const track = bar.parentElement;

    bar.style.width = `${percentage}%`;
    track.setAttribute("aria-valuenow", String(percentage));
    document.getElementById(`${name}GoalText`).textContent = `${formatNumber(target)} ${unit}`;
    document.getElementById(`${name}GoalSummary`).textContent =
        `${formatNumber(current)} of ${formatNumber(target)} ${unit} (${percentage}%)`;
}

function updateRing(name, current, target, unit) {
    const percentage = Math.min(Math.round((current / target) * 100), 100);
    const ring = document.getElementById(`${name}Ring`);
    ring.style.setProperty("--ring-progress", `${percentage}%`);
    ring.setAttribute("aria-valuenow", String(percentage));
    document.getElementById(`${name}RingPercent`).textContent = `${percentage}%`;
    document.getElementById(`${name}RingSummary`).textContent =
        `${formatNumber(current)} / ${formatNumber(target)} ${unit}`;
}

function updateProgress() {
    const selectedDate = progressDate.value || today;
    const dailyWorkouts = workouts.filter((entry) => entry.date === selectedDate);
    const dailyMeals = meals.filter((entry) => entry.date === selectedDate);
    const workoutMinutes = dailyWorkouts.reduce((total, entry) => total + entry.duration, 0);
    const caloriesBurned = dailyWorkouts.reduce((total, entry) => total + entry.calories, 0);
    const caloriesEaten = dailyMeals.reduce((total, entry) => total + entry.calories, 0);
    const proteinEaten = dailyMeals.reduce((total, entry) => total + entry.protein, 0);
    const weekDates = getWeekDateKeys(selectedDate);
    const weeklyWorkouts = workouts.filter((entry) => weekDates.includes(entry.date)).length;

    document.getElementById("allTimeWorkoutCount").textContent = formatNumber(workouts.length);
    document.getElementById("workoutCount").textContent = formatNumber(dailyWorkouts.length);
    document.getElementById("workoutMinutes").textContent = formatNumber(workoutMinutes);
    document.getElementById("caloriesBurned").textContent = formatNumber(caloriesBurned);
    document.getElementById("caloriesEaten").textContent = formatNumber(caloriesEaten);
    document.getElementById("proteinEaten").textContent = formatNumber(proteinEaten);

    updateGoalProgress("activity", workoutMinutes, goals.activityMinutes, "min");
    updateGoalProgress("burn", caloriesBurned, goals.caloriesBurned, "kcal");
    updateGoalProgress("calorie", caloriesEaten, goals.foodCalories, "kcal");
    updateGoalProgress("protein", proteinEaten, goals.proteinGrams, "g");
    updateGoalProgress("weeklyWorkout", weeklyWorkouts, goals.weeklyWorkouts, "workouts");

    updateRing("activity", workoutMinutes, goals.activityMinutes, "min");
    updateRing("burn", caloriesBurned, goals.caloriesBurned, "kcal");
    updateRing("protein", proteinEaten, goals.proteinGrams, "g");
    renderChart(selectedDate);
    renderAchievements(selectedDate);
}

function renderChart(selectedDate) {
    if (!window.Chart) {
        announce("The weekly chart could not load. Check your internet connection and reload.", true);
        return;
    }

    const styles = getComputedStyle(document.documentElement);
    const chartTheme = {
        bar: styles.getPropertyValue("--chart-bar").trim(),
        hover: styles.getPropertyValue("--chart-hover").trim(),
        text: styles.getPropertyValue("--chart-text").trim(),
        grid: styles.getPropertyValue("--chart-grid").trim(),
        tooltip: styles.getPropertyValue("--chart-tooltip").trim(),
        tooltipText: styles.getPropertyValue("--chart-tooltip-text").trim()
    };
    const weekDates = getWeekDateKeys(selectedDate);
    const labels = [];
    const values = weekDates.map((dateKey) => {
        const date = new Date(`${dateKey}T00:00:00`);
        labels.push(date.toLocaleDateString(undefined, { weekday: "short" }));
        return workouts
            .filter((entry) => entry.date === dateKey)
            .reduce((total, entry) => total + entry.duration, 0);
    });

    if (!weeklyChart) {
        weeklyChart = new window.Chart(chartCanvas, {
            type: "bar",
            data: {
                labels,
                datasets: [{
                    label: "Workout minutes",
                    data: values,
                    backgroundColor: chartTheme.bar,
                    hoverBackgroundColor: chartTheme.hover,
                    borderRadius: 8,
                    maxBarThickness: 42
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: chartTheme.tooltip,
                        titleColor: chartTheme.tooltipText,
                        bodyColor: chartTheme.tooltipText,
                        callbacks: {
                            label: (context) => `${context.parsed.y} workout minutes`
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: chartTheme.text }
                    },
                    y: {
                        beginAtZero: true,
                        ticks: { precision: 0, color: chartTheme.text },
                        grid: { color: chartTheme.grid }
                    }
                }
            }
        });
        return;
    }

    weeklyChart.data.labels = labels;
    weeklyChart.data.datasets[0].data = values;
    weeklyChart.data.datasets[0].backgroundColor = chartTheme.bar;
    weeklyChart.data.datasets[0].hoverBackgroundColor = chartTheme.hover;
    weeklyChart.options.scales.x.ticks.color = chartTheme.text;
    weeklyChart.options.scales.y.ticks.color = chartTheme.text;
    weeklyChart.options.scales.y.grid.color = chartTheme.grid;
    weeklyChart.options.plugins.tooltip.backgroundColor = chartTheme.tooltip;
    weeklyChart.options.plugins.tooltip.titleColor = chartTheme.tooltipText;
    weeklyChart.options.plugins.tooltip.bodyColor = chartTheme.tooltipText;
    weeklyChart.update();
}

function renderAchievements(selectedDate) {
    const weeklyCount = workouts.filter((entry) => getWeekDateKeys(selectedDate).includes(entry.date)).length;
    const totalMinutes = workouts.reduce((total, entry) => total + entry.duration, 0);
    const achievements = [
        {
            title: "First workout",
            description: `${Math.min(workouts.length, 1)} / 1 workout`,
            unlocked: workouts.length >= 1
        },
        {
            title: "Five workouts",
            description: `${Math.min(workouts.length, 5)} / 5 workouts`,
            unlocked: workouts.length >= 5
        },
        {
            title: "Five active hours",
            description: `${formatNumber(Math.min(totalMinutes, 300))} / 300 minutes`,
            unlocked: totalMinutes >= 300
        },
        {
            title: "Weekly goal",
            description: `${Math.min(weeklyCount, goals.weeklyWorkouts)} / ${formatNumber(goals.weeklyWorkouts)} workouts this week`,
            unlocked: weeklyCount >= goals.weeklyWorkouts
        }
    ];
    const list = document.getElementById("achievementList");
    list.textContent = "";

    achievements.forEach((achievement) => {
        const item = document.createElement("li");
        item.className = achievement.unlocked ? "achievement is-unlocked" : "achievement";

        const icon = document.createElement("span");
        icon.className = "achievement-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = achievement.unlocked ? "★" : "•";

        const details = document.createElement("div");
        details.className = "achievement-details";

        const title = document.createElement("strong");
        title.textContent = achievement.title;

        const description = document.createElement("span");
        description.textContent = achievement.unlocked ? "Unlocked" : achievement.description;

        details.append(title, description);
        item.append(icon, details);
        list.appendChild(item);
    });
}

function updateWeightProgress() {
    const sortedLogs = weightLogs.slice().sort((first, second) => first.date.localeCompare(second.date));
    const startingLog = sortedLogs[0];
    const latestLog = sortedLogs[sortedLogs.length - 1];
    const targetWeight = goals.weightTargetKg;
    const progressTrack = document.querySelector("#weight .progress-track");
    const progressBar = document.getElementById("weightProgressBar");
    let percentage = 0;
    let summary = "Log your starting weight to begin.";

    if (startingLog && latestLog && Number.isFinite(targetWeight)) {
        const start = startingLog.weightKg;
        const current = latestLog.weightKg;
        const distanceToTarget = Math.abs(start - targetWeight);
        const progressMade = targetWeight < start ? start - current : current - start;
        percentage = distanceToTarget === 0
            ? (current === targetWeight ? 100 : 0)
            : Math.min(Math.max(Math.round((progressMade / distanceToTarget) * 100), 0), 100);
        summary = `${current.toFixed(1)} kg now | ${targetWeight.toFixed(1)} kg target | ${percentage}% complete`;
    } else if (latestLog && !Number.isFinite(targetWeight)) {
        summary = `${latestLog.weightKg.toFixed(1)} kg recorded. Add a target weight to track progress.`;
    }

    progressBar.style.width = `${percentage}%`;
    progressTrack.setAttribute("aria-valuenow", String(percentage));
    document.getElementById("weightProgressPercent").textContent = `${percentage}%`;
    document.getElementById("weightGoalSummary").textContent = summary;
}

function render() {
    renderList(
        document.getElementById("workoutList"),
        workouts,
        (entry) => `${entry.exerciseType} | ${formatDate(entry.date)} | ${entry.duration} min | ${formatNumber(entry.calories)} kcal burned`,
        { editable: true, removable: true }
    );
    renderList(
        document.getElementById("mealList"),
        meals,
        (entry) => `${formatDate(entry.date)} | ${entry.mealType} | ${formatNumber(entry.calories)} kcal | ${formatNumber(entry.protein)} g protein`,
        { removable: true }
    );
    renderList(
        document.getElementById("weightList"),
        weightLogs,
        (entry) => `${formatDate(entry.date)} | ${entry.weightKg.toFixed(1)} kg`,
        { limit: 5, getTitle: () => "Weight entry", emptyText: "No weight entries yet." }
    );

    document.getElementById("activityGoal").value = goals.activityMinutes;
    document.getElementById("burnGoal").value = goals.caloriesBurned;
    document.getElementById("calorieGoal").value = goals.foodCalories;
    document.getElementById("proteinGoal").value = goals.proteinGrams;
    document.getElementById("weeklyWorkoutGoal").value = goals.weeklyWorkouts;
    const latestWeight = weightLogs.slice().sort((first, second) => second.createdAt - first.createdAt)[0];
    document.getElementById("currentWeight").value = latestWeight ? latestWeight.weightKg : "";
    document.getElementById("targetWeight").value = Number.isFinite(goals.weightTargetKg)
        ? goals.weightTargetKg
        : "";

    updateWeightProgress();
    updateProgress();
}

function resetWorkoutEditor() {
    editingWorkoutId = null;
    workoutForm.reset();
    document.getElementById("workoutDate").value = today;
    document.getElementById("workoutSubmit").textContent = "Add workout";
    document.getElementById("cancelWorkoutEdit").hidden = true;
}

function beginWorkoutEdit(id) {
    const workout = workouts.find((entry) => entry.id === id);
    if (!workout) {
        return;
    }

    editingWorkoutId = id;
    document.getElementById("exercise").value = workout.name;
    document.getElementById("exerciseType").value = workout.exerciseType;
    document.getElementById("duration").value = workout.duration;
    document.getElementById("calories").value = workout.calories;
    document.getElementById("workoutDate").value = workout.date;
    document.getElementById("workoutSubmit").textContent = "Save changes";
    document.getElementById("cancelWorkoutEdit").hidden = false;
    announce(`Editing ${workout.name}.`);
    workoutForm.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("exercise").focus();
}

function removeEntry(list, collection, id) {
    const entry = collection.find((item) => item.id === id);
    if (!entry) {
        return;
    }

    if (list === "workout") {
        workouts = workouts.filter((item) => item.id !== id);
        if (editingWorkoutId === id) {
            resetWorkoutEditor();
        }
    } else if (list === "meal") {
        meals = meals.filter((item) => item.id !== id);
    } else {
        return;
    }

    const saved = saveData();
    render();
    if (saved) {
        announce(`${entry.name} deleted.`);
    }
}

workoutForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!workoutForm.reportValidity()) {
        return;
    }

    const formData = new FormData(workoutForm);
    const name = String(formData.get("exercise")).trim();
    if (!name) {
        announce("Enter an exercise name before saving.", true);
        return;
    }

    const workout = {
        id: editingWorkoutId || createId(),
        name,
        exerciseType: String(formData.get("exerciseType")),
        duration: Number(formData.get("duration")),
        calories: Number(formData.get("calories")),
        date: String(formData.get("date")),
        createdAt: Date.now()
    };

    if (editingWorkoutId) {
        workouts = workouts.map((entry) => entry.id === editingWorkoutId ? workout : entry);
    } else {
        workouts.push(workout);
    }

    const wasEditing = Boolean(editingWorkoutId);
    const saved = saveData();
    resetWorkoutEditor();
    render();
    if (saved) {
        announce(wasEditing ? "Workout updated." : "Workout added to your log.");
    }
});

document.getElementById("cancelWorkoutEdit").addEventListener("click", () => {
    resetWorkoutEditor();
    announce("Workout edit cancelled.");
});

mealForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!mealForm.reportValidity()) {
        return;
    }

    const formData = new FormData(mealForm);
    const name = String(formData.get("food")).trim();
    if (!name) {
        announce("Enter a food name before saving.", true);
        return;
    }

    meals.push({
        id: createId(),
        name,
        mealType: String(formData.get("mealType")),
        calories: Number(formData.get("calories")),
        protein: Number(formData.get("protein")),
        date: String(formData.get("date")),
        createdAt: Date.now()
    });

    const saved = saveData();
    mealForm.reset();
    document.getElementById("mealDate").value = today;
    render();
    if (saved) {
        announce("Meal added to your food log.");
    }
});

goalsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!goalsForm.reportValidity()) {
        return;
    }

    const formData = new FormData(goalsForm);
    goals = {
        ...goals,
        activityMinutes: Number(formData.get("activityGoal")),
        caloriesBurned: Number(formData.get("burnGoal")),
        foodCalories: Number(formData.get("calorieGoal")),
        proteinGrams: Number(formData.get("proteinGoal")),
        weeklyWorkouts: Number(formData.get("weeklyWorkoutGoal"))
    };

    const saved = saveData();
    render();
    if (saved) {
        announce("Daily and weekly goals saved.");
    }
});

weightForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!weightForm.reportValidity()) {
        return;
    }

    const formData = new FormData(weightForm);
    const weightKg = Number(formData.get("currentWeight"));
    const targetWeightKg = Number(formData.get("targetWeight"));
    if (!Number.isFinite(weightKg) || !Number.isFinite(targetWeightKg) || weightKg <= 0 || targetWeightKg <= 0) {
        announce("Enter valid current and target weights.", true);
        return;
    }

    weightLogs.push({
        id: createId(),
        weightKg,
        date: today,
        createdAt: Date.now()
    });
    goals = { ...goals, weightTargetKg: targetWeightKg };

    const saved = saveData();
    render();
    if (saved) {
        announce("Weight and target saved.");
    }
});

document.getElementById("workoutList").addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("[data-edit], [data-remove]") : null;
    if (!button) {
        return;
    }
    if (button.dataset.edit) {
        beginWorkoutEdit(button.dataset.edit);
    } else if (button.dataset.remove) {
        removeEntry("workout", workouts, button.dataset.remove);
    }
});

document.getElementById("mealList").addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("[data-remove]") : null;
    if (button) {
        removeEntry("meal", meals, button.dataset.remove);
    }
});

progressDate.addEventListener("change", updateProgress);
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    renderChart(progressDate.value || today);
});
progressDate.value = today;
document.getElementById("workoutDate").value = today;
document.getElementById("mealDate").value = today;
render();
