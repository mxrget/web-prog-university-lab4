const cityForm = document.querySelector("#city-form");
const cityInput = document.querySelector("#city-input");
const citySuggestions = document.querySelector("#city-suggestions");
const cityMessage = document.querySelector("#city-message");
const cityContext = document.querySelector("#city-context");
const addCityButton = document.querySelector("#add-city-button");
const geolocationButton = document.querySelector("#geolocation-button");
const locationPicker = document.querySelector("#location-picker");
const locationSelect = document.querySelector("#location-select");
const locationCount = document.querySelector("#location-count");
const locationMessage = document.querySelector("#location-message");
const forecastHeader = document.querySelector(".forecast-header");
const forecastTitle = document.querySelector("#forecast-title");
const forecastStatus = document.querySelector(".forecast-status");
const forecastResult = document.querySelector(".forecast-result");
const refreshButton = document.querySelector("#refresh-button");
const removeLocationButton = document.querySelector("#remove-location-button");
const dayCards = document.querySelectorAll(".day");
const storageKey = "weather-locations";
const locations = [];
const forecasts = new Map();

let searchTimer;
let searchRequest;
let geolocationAttempt = 0;

function getSelectedLocation() {
    return locations.find((location) => location.id === locationSelect.value);
}

function saveLocations() {
    try {
        localStorage.setItem(storageKey, JSON.stringify({
            locations,
            selectedId: locationSelect.value
        }));
    } catch {
        // При недоступном хранилище список всё равно работает до перезагрузки.
    }
}

function selectLocation(location) {
    locationSelect.value = location.id;
    locationMessage.textContent = "";
    saveLocations();
    showForecast(location);
}

function updateLocationPicker() {
    locationCount.textContent = locations.length;
    locationPicker.hidden = locations.length < 2;
    forecastTitle.hidden = !locationPicker.hidden;
}

function insertLocation(location, first = false) {
    const option = document.createElement("option");
    option.value = location.id;
    option.textContent = location.name;
    if (first) {
        locations.unshift(location);
        locationSelect.prepend(option);
    } else {
        locations.push(location);
        locationSelect.append(option);
    }

    updateLocationPicker();
}

function addLocation(location) {
    const existing = locations.find((item) => item.id === location.id);
    if (!existing) {
        insertLocation(location);
    }
    selectLocation(existing ?? location);
    return !existing;
}

function showEmptyLocations() {
    forecastHeader.hidden = true;
    forecastResult.hidden = true;
    forecastStatus.classList.remove("is-error");
    showCityForm("Список местоположений пуст.");
}

function removeSelectedLocation() {
    const index = locationSelect.selectedIndex;
    if (index < 0) {
        return;
    }

    cancelGeolocationRequest();
    const [removed] = locations.splice(index, 1);
    locationSelect.remove(index);
    forecasts.get(removed.id)?.controller.abort();
    forecasts.delete(removed.id);
    updateLocationPicker();

    if (locations.length) {
        selectLocation(locations[0]);
        (locationPicker.hidden ? addCityButton : locationSelect).focus();
    } else {
        saveLocations();
        showEmptyLocations();
        cityInput.focus();
        requestLocation();
    }
    locationMessage.textContent = `Из списка удалено «${removed.name}».`;
}

function restoreLocations() {
    let saved;
    try {
        saved = JSON.parse(localStorage.getItem(storageKey));
    } catch {
        return;
    }
    if (!Array.isArray(saved?.locations)) {
        return;
    }
    if (saved.locations.length === 0) {
        showEmptyLocations();
        return;
    }

    for (const location of saved.locations) {
        if (typeof location?.id === "string" && typeof location.name === "string" &&
            Number.isFinite(location.latitude) && Math.abs(location.latitude) <= 90 &&
            Number.isFinite(location.longitude) && Math.abs(location.longitude) <= 180 &&
            !locations.some((item) => item.id === location.id)) {
            insertLocation(location);
        }
    }

    if (!locations.length) {
        return;
    }

    const selected = locations.find((location) => location.id === saved.selectedId) ?? locations[0];
    locationSelect.value = selected.id;
    refreshForecasts();
}

function formatTemperature(value) {
    if (!Number.isFinite(value)) {
        return "?";
    }
    return `${value.toLocaleString("ru-RU")} °C`;
}

async function fetchForecast(location, signal) {
    const params = new URLSearchParams({
        latitude: location.latitude,
        longitude: location.longitude,
        daily: "temperature_2m_max,temperature_2m_min",
        timezone: "auto",
        forecast_days: 3
    });
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
        cache: "no-store",
        signal
    });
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
    return daily;
}

function requestForecast(location) {
    forecasts.get(location.id)?.controller.abort();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const promise = fetchForecast(location, controller.signal)
        .catch(() => null)
        .finally(() => clearTimeout(timer));
    const request = { controller, promise };
    forecasts.set(location.id, request);
    return request;
}

async function showForecast(location) {
    forecastTitle.textContent = location.name;
    forecastHeader.hidden = false;
    removeLocationButton.setAttribute("aria-label", `Удалить «${location.name}»`);
    forecastStatus.textContent = "Загружаем прогноз…";
    forecastStatus.classList.remove("is-error");
    forecastResult.hidden = true;

    const request = forecasts.get(location.id) ?? requestForecast(location);
    const daily = await request.promise;
    if (locationSelect.value !== location.id || forecasts.get(location.id) !== request) {
        return;
    }
    if (!daily) {
        forecastStatus.textContent = "Не удалось загрузить прогноз погоды.";
        forecastStatus.classList.add("is-error");
        return;
    }

    dayCards.forEach((card, index) => {
        card.querySelector(".temperature-max").textContent = formatTemperature(daily.temperature_2m_max[index]);
        card.querySelector(".temperature-min").textContent = formatTemperature(daily.temperature_2m_min[index]);
    });
    forecastResult.hidden = false;
    forecastStatus.textContent = "Прогноз загружен.";
}

async function refreshForecasts() {
    refreshButton.disabled = true;
    refreshButton.textContent = "Обновляем…";
    const requestedLocations = [...locations];
    const requests = requestedLocations.map(requestForecast);
    showForecast(getSelectedLocation());
    const results = await Promise.all(requests.map((request) => request.promise));
    const failed = results.some((daily, index) =>
        daily === null && forecasts.get(requestedLocations[index].id) === requests[index]
    );
    if (failed && !forecastResult.hidden) {
        forecastStatus.textContent = "Часть прогнозов не обновилась.";
        forecastStatus.classList.add("is-error");
    }
    refreshButton.disabled = false;
    refreshButton.textContent = "Обновить";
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
    addCityButton.textContent = open ? "Скрыть поиск" : "Добавить место";
    if (!open) {
        cancelGeolocationRequest();
    }
}

function closeCitySearch() {
    clearTimeout(searchTimer);
    searchRequest?.abort();
    cityInput.value = "";
    clearCitySuggestions();
    setCityMessage("");
    cityContext.hidden = true;
    setCityFormOpen(false);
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
            closeCitySearch();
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

function setCityContext(message) {
    cityContext.hidden = false;
    cityContext.textContent = message;
}

function showCityForm(message) {
    setCityFormOpen(true);
    setCityContext(message);
    forecastStatus.textContent = "";
}

function cancelGeolocationRequest() {
    if (geolocationButton.disabled) {
        geolocationAttempt++;
        geolocationButton.disabled = false;
        cityContext.hidden = true;
    }
}

function useCurrentLocation(coords, manual) {
    const selected = getSelectedLocation();
    const existing = locations.find((location) => location.id === "current");
    if (existing && !manual && existing.latitude === coords.latitude && existing.longitude === coords.longitude) {
        return false;
    }

    const current = existing ?? {
        id: "current",
        name: "Текущее местоположение"
    };
    current.latitude = coords.latitude;
    current.longitude = coords.longitude;
    if (!existing) {
        insertLocation(current, true);
    }
    requestForecast(current);

    if (manual || !selected || selected === current) {
        selectLocation(current);
    } else {
        locationSelect.value = selected.id;
        saveLocations();
    }
    return !existing;
}

function requestLocation(manual = false) {
    const showError = (message) => {
        if (manual) {
            setCityContext(message);
        } else if (!locations.length) {
            showCityForm(message);
        }
    };
    if (!navigator.geolocation || !window.isSecureContext) {
        showError("Геолокация недоступна.");
        return;
    }

    const attempt = ++geolocationAttempt;
    geolocationButton.disabled = true;
    const loadingMessage = "Определяем текущее местоположение…";
    if (manual || (!locations.length && !cityForm.hidden)) {
        setCityContext(loadingMessage);
    } else if (!locations.length) {
        forecastStatus.textContent = loadingMessage;
    }
    navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
            if (attempt !== geolocationAttempt) {
                return;
            }
            geolocationButton.disabled = false;
            const closeSearch = manual || (!locations.length && !cityForm.hidden);
            const added = useCurrentLocation(coords, manual);
            if (closeSearch) {
                closeCitySearch();
                addCityButton.focus();
            }
            if (manual) {
                locationMessage.textContent = added
                    ? "Текущее местоположение добавлено в список."
                    : "Координаты текущего местоположения обновлены.";
            }
        },
        (error) => {
            if (attempt !== geolocationAttempt) {
                return;
            }
            geolocationButton.disabled = false;
            const message = error.code === error.PERMISSION_DENIED
                ? "Доступ к геолокации не предоставлен. Проверьте разрешение в настройках сайта."
                : "Не удалось определить местоположение.";
            showError(message);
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

locationSelect.addEventListener("change", () => selectLocation(getSelectedLocation()));
refreshButton.addEventListener("click", refreshForecasts);
removeLocationButton.addEventListener("click", removeSelectedLocation);
geolocationButton.addEventListener("click", () => requestLocation(true));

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

restoreLocations();
requestLocation();
