import os
from langchain.chat_models import init_chat_model
from langchain_core.language_models.chat_models import BaseChatModel

def get_chat_model(
    model_name: str | None = None,
    temperature: float = 0.3,
    max_tokens: int | None = None,
) -> BaseChatModel:
    """
    Get a chat model initialized using LangChain's init_chat_model.
    Defaults to the GROQ_MODEL environment variable or 'qwen/qwen3-32b'.
    """
    model = model_name or os.getenv("GROQ_MODEL", "qwen/qwen3-32b")
    provider = "groq"
    
    # Clamp max_tokens to at most 4096 to prevent triggering Groq TPM rate limits.
    # Groq models have a maximum output limit of 4096 tokens anyway.
    if max_tokens is not None:
        clamped_max_tokens = min(max_tokens, 4096)
    else:
        clamped_max_tokens = 4096

    kwargs = {
        "temperature": temperature,
        "max_tokens": clamped_max_tokens,
    }
        
    return init_chat_model(
        model=model,
        model_provider=provider,
        **kwargs
    )
