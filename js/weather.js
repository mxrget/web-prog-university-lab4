const cityForm = document.querySelector("#city-form");
const cityInput = document.querySelector("#city-input");
const citySuggestions = document.querySelector("#city-suggestions");
const cityMessage = document.querySelector("#city-message");
const cityContext = document.querySelector("#city-context");
const addCityButton = document.querySelector("#add-city-button");
const locationPicker = document.querySelector("#location-picker");
const locationSelect = document.querySelector("#location-select");
const locationCount = document.querySelector("#location-count");
const locationMessage = document.querySelector("#location-message");
const forecastHeader = document.querySelector(".forecast-header");
const forecastTitle = document.querySelector("#forecast-title");
const forecastStatus = document.querySelector(".forecast-status");
const forecastResult = document.querySelector(".forecast-result");
const dayCards = document.querySelectorAll(".day");
const locations = [];

let searchTimer;
let searchRequest;
let forecastRequest;

function selectLocation(location) {
    locationSelect.value = location.id;
    locationMessage.textContent = "";
    loadForecast(location.latitude, location.longitude, location.name);
}

function addLocation(location) {
    const existing = locations.find((item) => item.id === location.id);
    if (existing) {
        selectLocation(existing);
        return false;
    }

    locations.push(location);
    const option = document.createElement("option");
    option.value = location.id;
    option.textContent = location.name;
    locationSelect.append(option);

    locationCount.textContent = locations.length;
    locationPicker.hidden = locations.length < 2;
    forecastTitle.hidden = !locationPicker.hidden;
    selectLocation(location);
    return true;
}

function formatTemperature(value) {
    if (!Number.isFinite(value)) {
        return "?";
    }
    return `${value.toLocaleString("ru-RU")} °C`;
}

async function loadForecast(latitude, longitude, locationName) {
    forecastRequest?.abort();
    const request = new AbortController();
    forecastRequest = request;

    forecastTitle.textContent = locationName;
    forecastHeader.hidden = false;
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
        const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
            signal: request.signal
        });
        if (!response.ok) {
            throw new Error("Ошибка запроса прогноза");
        }

        const { daily } = await response.json();
        if (request.signal.aborted) {
            return;
        }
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
        if (request.signal.aborted) {
            return;
        }
        forecastStatus.textContent = "Не удалось загрузить прогноз погоды.";
        forecastStatus.classList.add("is-error");
    }
}

function setCityMessage(message, isError = false) {
    cityMessage.textContent = message;
    cityMessage.classList.toggle("is-error", isError);
    cityInput.setAttribute("aria-invalid", String(isError));
}

function clearCitySuggestions() {
    citySuggestions.hidden = true;
    citySuggestions.replaceChildren();
}

function setCityFormOpen(open) {
    cityForm.hidden = !open;
    addCityButton.setAttribute("aria-expanded", String(open));
    addCityButton.textContent = open ? "Скрыть поиск" : "Добавить город";
}

function showCitySuggestions(cities) {
    for (const city of cities) {
        const parts = [city.name, city.admin1, city.country].filter(Boolean);
        const label = [...new Set(parts)].join(", ");
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;

        button.addEventListener("click", () => {
            cityContext.hidden = true;
            cityInput.value = "";
            clearCitySuggestions();
            setCityFormOpen(false);
            const added = addLocation({
                id: String(city.id),
                name: label,
                latitude: city.latitude,
                longitude: city.longitude
            });
            locationMessage.textContent = added
                ? `Город «${city.name}» добавлен в список.`
                : `Город «${city.name}» уже в списке.`;
            addCityButton.focus();
        });

        item.append(button);
        citySuggestions.append(item);
    }
    citySuggestions.hidden = !cityForm.contains(document.activeElement);
}

function isCity(city) {
    const code = city.feature_code;
    return code === "PPL" || code === "PPLC" || code === "PPLG" || code?.startsWith("PPLA");
}

async function searchCities(name, signal) {
    setCityMessage("Ищем города…");
    const params = new URLSearchParams({ name, count: 10, language: "ru" });

    try {
        const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, { signal });
        if (!response.ok) {
            throw new Error("Ошибка поиска города");
        }

        const data = await response.json();
        if (signal.aborted) {
            return;
        }

        const cities = (data.results ?? []).filter(isCity);
        if (cities.length === 0) {
            setCityMessage("Город не найден.", true);
            return;
        }

        setCityMessage("");
        showCitySuggestions(cities);
    } catch {
        if (!signal.aborted) {
            setCityMessage("Не удалось выполнить поиск. Попробуйте ещё раз.", true);
        }
    }
}

function scheduleCitySearch(submitted = false) {
    clearTimeout(searchTimer);
    searchRequest?.abort();
    clearCitySuggestions();
    setCityMessage("");

    const name = cityInput.value.trim();
    if (name.length < 2) {
        if (submitted) {
            setCityMessage("Введите хотя бы два символа.", true);
        }
        return;
    }

    const request = new AbortController();
    searchRequest = request;
    searchTimer = setTimeout(() => searchCities(name, request.signal), submitted ? 0 : 300);
}

function showCityForm(message) {
    cityForm.hidden = false;
    cityContext.textContent = message;
    forecastStatus.textContent = "";
}

function requestLocation() {
    if (!navigator.geolocation || !window.isSecureContext) {
        showCityForm("Геолокация недоступна.");
        return;
    }

    forecastStatus.textContent = "Определяем текущее местоположение…";
    navigator.geolocation.getCurrentPosition(
        ({ coords }) => addLocation({
            id: "current",
            name: "Текущее местоположение",
            latitude: coords.latitude,
            longitude: coords.longitude
        }),
        (error) => {
            const message = error.code === error.PERMISSION_DENIED
                ? "Доступ к геолокации не предоставлен."
                : "Не удалось определить местоположение.";
            showCityForm(message);
        },
        { timeout: 10000 }
    );
}

addCityButton.addEventListener("click", () => {
    const open = cityForm.hidden;
    setCityFormOpen(open);
    if (open) {
        locationMessage.textContent = "";
        cityInput.focus();
    }
});

locationSelect.addEventListener("change", () => {
    const location = locations.find((item) => item.id === locationSelect.value);
    selectLocation(location);
});

cityInput.addEventListener("input", () => scheduleCitySearch());
cityInput.addEventListener("focus", () => {
    citySuggestions.hidden = citySuggestions.childElementCount === 0;
});

cityForm.addEventListener("submit", (event) => {
    event.preventDefault();
    cityInput.focus();
    scheduleCitySearch(true);
});

cityForm.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !cityForm.contains(event.relatedTarget)) {
        citySuggestions.hidden = true;
    }
});

document.addEventListener("click", (event) => {
    if (!cityForm.contains(event.target)) {
        citySuggestions.hidden = true;
    }
});

cityForm.addEventListener("keydown", (event) => {
    if (citySuggestions.hidden) {
        return;
    }
    if (event.key === "Escape") {
        event.preventDefault();
        cityInput.focus();
        citySuggestions.hidden = true;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const buttons = [...citySuggestions.querySelectorAll("button")];
        const index = buttons.indexOf(event.target);
        if (index < 0 && event.target !== cityInput) {
            return;
        }
        event.preventDefault();
        if (event.key === "ArrowDown") {
            buttons[Math.min(index + 1, buttons.length - 1)].focus();
        } else if (index > 0) {
            buttons[index - 1].focus();
        } else {
            cityInput.focus();
        }
    }
});

requestLocation();
