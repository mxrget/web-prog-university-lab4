const cityForm = document.querySelector("#city-form");
const locationOption = document.querySelector("#location-select option");
const forecastStatus = document.querySelector(".forecast-status");
const forecastResult = document.querySelector(".forecast-result");
const dayCards = document.querySelectorAll(".day");

function formatTemperature(value) {
    if (!Number.isFinite(value)) {
        return "?";
    }
    return `${value.toLocaleString("ru-RU")} °C`;
}

async function loadForecast(latitude, longitude) {
    forecastStatus.textContent = "Загружаем прогноз…";
    forecastStatus.classList.remove("is-error");
    forecastResult.hidden = true;

    const params = new URLSearchParams({
        latitude,
        longitude,
        daily: "temperature_2m_max,temperature_2m_min",
        timezone: "auto",
        forecast_days: 3
    });

    try {
        const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
        if (!response.ok) {
            throw new Error("Ошибка запроса прогноза");
        }

        const { daily } = await response.json();
        const maximums = daily?.temperature_2m_max;
        const minimums = daily?.temperature_2m_min;
        if (!Array.isArray(maximums) || maximums.length !== dayCards.length ||
            !Array.isArray(minimums) || minimums.length !== dayCards.length) {
            throw new Error("Неполный прогноз");
        }

        dayCards.forEach((card, index) => {
            card.querySelector(".temperature-max").textContent = formatTemperature(maximums[index]);
            card.querySelector(".temperature-min").textContent = formatTemperature(minimums[index]);
        });

        forecastResult.hidden = false;
        forecastStatus.textContent = "Прогноз загружен.";
    } catch {
        forecastStatus.textContent = "Не удалось загрузить прогноз погоды.";
        forecastStatus.classList.add("is-error");
    }
}

function showCityForm(message) {
    cityForm.hidden = false;
    locationOption.textContent = "Город не выбран";
    forecastStatus.textContent = message;
    forecastStatus.classList.add("is-error");
}

function requestLocation() {
    if (!navigator.geolocation || !window.isSecureContext) {
        showCityForm("Геолокация недоступна.");
        return;
    }

    forecastStatus.textContent = "Определяем текущее местоположение…";
    navigator.geolocation.getCurrentPosition(
        ({ coords }) => loadForecast(coords.latitude, coords.longitude),
        (error) => {
            const message = error.code === error.PERMISSION_DENIED
                ? "Доступ к геолокации не предоставлен."
                : "Не удалось определить местоположение.";
            showCityForm(message);
        },
        { timeout: 10000 }
    );
}

requestLocation();
