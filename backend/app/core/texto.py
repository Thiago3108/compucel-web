def escapar_like(texto: str) -> str:
    """Para buscar % y _ literalmente en un LIKE/ILIKE (usar con escape="\\")."""
    return texto.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
