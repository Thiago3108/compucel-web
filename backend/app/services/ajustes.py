from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AjustesNegocio


async def obtener_ajustes(db: AsyncSession) -> AjustesNegocio:
    ajustes = await db.get(AjustesNegocio, 1)
    if ajustes is None:  # la migración inicial la crea; esto es solo por si acaso
        ajustes = AjustesNegocio(id=1, nombre="Mi taller")
        db.add(ajustes)
        await db.commit()
    return ajustes
