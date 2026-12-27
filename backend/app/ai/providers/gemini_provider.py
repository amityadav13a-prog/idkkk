"""Google Gemini provider using the official google-genai Interactions API."""

import logging

from app.ai.providers.base import (
    AIProvider,
    AIProviderError,
    AIQuotaExhaustedError,
    AIResponse,
    AIUnavailableError,
)
from app.core.config import Settings

logger = logging.getLogger(__name__)


class GeminiProvider(AIProvider):
    name = "gemini"
    supports_complex_reasoning = True

    def __init__(self, settings: Settings) -> None:
        self._api_key = (
            settings.gemini_api_key.get_secret_value().strip()
            if settings.gemini_api_key
            else ""
        )
        self._model = settings.gemini_model.strip()

    def is_configured(self) -> bool:
        return bool(self._api_key and self._model)

    def generate_text(
        self,
        prompt: str,
        *,
        system_instruction: str | None = None,
        previous_interaction_id: str | None = None,
    ) -> AIResponse:
        if not self.is_configured():
            raise AIUnavailableError(
                "Gemini provider is not configured. Set GEMINI_API_KEY and GEMINI_MODEL in backend/.env."
            )

        try:
            from google import genai
        except ImportError as exc:
            raise AIUnavailableError(
                "The 'google-genai' SDK is not installed in the backend environment."
            ) from exc

        try:
            client = genai.Client(
                api_key=self._api_key,
                http_options={"timeout": 45_000},
            )
            kwargs: dict = {
                "model": self._model,
                "input": prompt,
            }
            if system_instruction:
                kwargs["system_instruction"] = system_instruction
            if previous_interaction_id:
                kwargs["previous_interaction_id"] = previous_interaction_id

            interaction = client.interactions.create(**kwargs)
            text = getattr(interaction, "output_text", None) or ""
            return AIResponse(
                text=text.strip(),
                provider=self.name,
                model=self._model,
                interaction_id=getattr(interaction, "id", None),
            )
        except Exception as exc:
            msg = str(exc)
            lower = msg.lower()
            if "429" in lower or "quota" in lower or "resource_exhausted" in lower or "rate limit" in lower:
                raise AIQuotaExhaustedError(
                    "Gemini API quota or rate limit was reached. Please wait briefly or check your Google AI Studio quota."
                ) from exc
            if "401" in lower or "403" in lower or "api key" in lower or "unauthenticated" in lower:
                raise AIUnavailableError(
                    "Gemini API authentication failed. Verify GEMINI_API_KEY in backend/.env."
                ) from exc
            logger.warning("Gemini interaction failed: %s", type(exc).__name__)
            raise AIProviderError(f"Gemini request failed: {msg[:240]}") from exc

    def analyze_image(self, image_bytes: bytes, mime_type: str, prompt: str) -> AIResponse:
        """Analyze a crop damage photo via Gemini multimodal Interactions API."""
        import base64

        if not self.is_configured():
            raise AIUnavailableError("Gemini provider is not configured.")
        try:
            from google import genai
        except ImportError as exc:
            raise AIUnavailableError("The 'google-genai' SDK is not installed.") from exc

        b64 = base64.b64encode(image_bytes).decode("utf-8")
        try:
            client = genai.Client(
                api_key=self._api_key,
                http_options={"timeout": 45_000},
            )
            interaction = client.interactions.create(
                model=self._model,
                input=[
                    {"type": "image", "data": b64, "mime_type": mime_type},
                    {"type": "text", "text": prompt},
                ],
            )
            text = getattr(interaction, "output_text", None) or ""
            return AIResponse(
                text=text.strip(),
                provider=self.name,
                model=self._model,
                interaction_id=getattr(interaction, "id", None),
            )
        except Exception as exc:
            raise AIProviderError(f"Gemini image analysis failed: {str(exc)[:220]}") from exc
