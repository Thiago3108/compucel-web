"""esquema inicial

Revision ID: 0001
Revises: 
Create Date: 2026-11-27 14:15:21.209864
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0001'
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('ajustes_negocio',
    sa.Column('id', sa.Integer(), autoincrement=False, nullable=False),
    sa.Column('nombre', sa.String(length=120), server_default='', nullable=False),
    sa.Column('eslogan', sa.String(length=120), server_default='', nullable=False),
    sa.Column('direccion', sa.String(length=120), server_default='', nullable=False),
    sa.Column('ciudad', sa.String(length=120), server_default='', nullable=False),
    sa.Column('telefonos', sa.String(length=120), server_default='', nullable=False),
    sa.Column('nit', sa.String(length=40), server_default='', nullable=False),
    sa.Column('responsable', sa.String(length=120), server_default='', nullable=False),
    sa.Column('nota_legal', sa.Text(), server_default='', nullable=False),
    sa.Column('umbral_stock_bajo', sa.Integer(), server_default='2', nullable=False),
    sa.CheckConstraint('id = 1', name=op.f('ck_ajustes_negocio_fila_unica')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_ajustes_negocio'))
    )
    # La única fila de ajustes. El nombre real se pone con `python -m app.cli crear-admin --negocio`.
    op.execute("INSERT INTO ajustes_negocio (id, nombre) VALUES (1, 'Mi taller')")
    op.create_table('productos',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('nombre', sa.String(length=150), nullable=False),
    sa.Column('descripcion', sa.Text(), server_default='', nullable=False),
    sa.Column('costo', sa.BigInteger(), server_default='0', nullable=False),
    sa.Column('precio_venta', sa.BigInteger(), nullable=False),
    sa.Column('stock', sa.Integer(), server_default='0', nullable=False),
    sa.Column('ubicacion', sa.String(length=100), server_default='', nullable=False),
    sa.Column('codigo_barras', sa.String(length=64), nullable=True),
    sa.Column('activo', sa.Boolean(), server_default=sa.true(), nullable=False),
    sa.Column('creado_en', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.CheckConstraint('costo >= 0 AND precio_venta >= 0', name=op.f('ck_productos_precios_no_negativos')),
    sa.CheckConstraint('stock >= 0', name=op.f('ck_productos_stock_no_negativo')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_productos'))
    )
    op.create_index('uq_productos_codigo_barras_activo', 'productos', ['codigo_barras'], unique=True, postgresql_where=sa.text('activo AND codigo_barras IS NOT NULL'), sqlite_where=sa.text('activo AND codigo_barras IS NOT NULL'))
    # Autogenerate no detecta índices sobre expresiones: escrito a mano (ver models/inventario.py).
    op.create_index('uq_productos_nombre_activo', 'productos', [sa.text('lower(nombre)')], unique=True, postgresql_where=sa.text('activo'), sqlite_where=sa.text('activo'))

    op.create_table('usuarios',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('nombre', sa.String(length=80), nullable=False),
    sa.Column('usuario', sa.String(length=40), nullable=False),
    sa.Column('clave_hash', sa.String(length=255), nullable=False),
    sa.Column('rol', sa.Enum('ADMIN', 'EMPLEADO', name='rol', native_enum=False, create_constraint=True, length=20), nullable=False),
    sa.Column('activo', sa.Boolean(), server_default=sa.true(), nullable=False),
    sa.Column('version_token', sa.Integer(), server_default='0', nullable=False),
    sa.Column('creado_en', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_usuarios')),
    sa.UniqueConstraint('usuario', name=op.f('uq_usuarios_usuario'))
    )
    op.create_table('movimientos',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('producto_id', sa.Integer(), nullable=False),
    sa.Column('tipo', sa.Enum('ENTRADA', 'SALIDA', name='tipo_movimiento', native_enum=False, create_constraint=True, length=20), nullable=False),
    sa.Column('cantidad', sa.Integer(), nullable=False),
    sa.Column('razon', sa.String(length=120), nullable=False),
    sa.Column('fecha', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column('usuario_id', sa.Integer(), nullable=True),
    sa.CheckConstraint('cantidad > 0', name=op.f('ck_movimientos_cantidad_positiva')),
    sa.ForeignKeyConstraint(['producto_id'], ['productos.id'], name=op.f('fk_movimientos_producto_id_productos')),
    sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], name=op.f('fk_movimientos_usuario_id_usuarios')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_movimientos'))
    )
    op.create_index(op.f('ix_movimientos_fecha'), 'movimientos', ['fecha'], unique=False)
    op.create_index(op.f('ix_movimientos_producto_id'), 'movimientos', ['producto_id'], unique=False)

    op.create_table('pedidos',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('proveedor', sa.String(length=120), server_default='', nullable=False),
    sa.Column('total', sa.BigInteger(), nullable=False),
    sa.Column('fecha', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column('usuario_id', sa.Integer(), nullable=True),
    sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], name=op.f('fk_pedidos_usuario_id_usuarios')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_pedidos'))
    )
    op.create_index(op.f('ix_pedidos_fecha'), 'pedidos', ['fecha'], unique=False)

    op.create_table('recibos',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('nombre_cliente', sa.String(length=120), nullable=False),
    sa.Column('telefono_cliente', sa.String(length=40), server_default='', nullable=False),
    sa.Column('cedula_cliente', sa.String(length=30), server_default='', nullable=False),
    sa.Column('referencia_celular', sa.String(length=120), nullable=False),
    sa.Column('procedimiento', sa.Text(), nullable=False),
    sa.Column('clave_dispositivo', sa.String(length=60), nullable=True),
    sa.Column('precio', sa.BigInteger(), nullable=False),
    sa.Column('abono', sa.BigInteger(), server_default='0', nullable=False),
    sa.Column('fecha_registro', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column('fecha_entrega_estimada', sa.DateTime(timezone=True), nullable=False),
    sa.Column('estado', sa.Enum('SIN_ARREGLAR', 'ARREGLADO', 'ENTREGADO', name='estado_recibo', native_enum=False, create_constraint=True, length=20), server_default='SIN_ARREGLAR', nullable=False),
    sa.Column('fecha_arreglado', sa.DateTime(timezone=True), nullable=True),
    sa.Column('fecha_entrega_real', sa.DateTime(timezone=True), nullable=True),
    sa.Column('usuario_id', sa.Integer(), nullable=True),
    sa.CheckConstraint('precio >= 0 AND abono >= 0', name=op.f('ck_recibos_valores_no_negativos')),
    sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], name=op.f('fk_recibos_usuario_id_usuarios')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_recibos'))
    )
    op.create_index(op.f('ix_recibos_estado'), 'recibos', ['estado'], unique=False)
    op.create_index(op.f('ix_recibos_fecha_registro'), 'recibos', ['fecha_registro'], unique=False)
    op.create_index(op.f('ix_recibos_nombre_cliente'), 'recibos', ['nombre_cliente'], unique=False)

    op.create_table('detalle_pedido',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('pedido_id', sa.Integer(), nullable=True),
    sa.Column('nombre', sa.String(length=150), nullable=False),
    sa.Column('cantidad', sa.Integer(), nullable=False),
    sa.Column('costo_unitario', sa.BigInteger(), nullable=False),
    sa.Column('precio_venta', sa.BigInteger(), server_default='0', nullable=False),
    sa.Column('marcado', sa.Boolean(), server_default=sa.false(), nullable=False),
    sa.Column('producto_id', sa.Integer(), nullable=True),
    sa.Column('codigo_barras', sa.String(length=64), nullable=True),
    sa.Column('creado_en', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.CheckConstraint('cantidad > 0', name=op.f('ck_detalle_pedido_cantidad_positiva')),
    sa.CheckConstraint('costo_unitario >= 0 AND precio_venta >= 0', name=op.f('ck_detalle_pedido_precios_no_negativos')),
    sa.ForeignKeyConstraint(['pedido_id'], ['pedidos.id'], name=op.f('fk_detalle_pedido_pedido_id_pedidos'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['producto_id'], ['productos.id'], name=op.f('fk_detalle_pedido_producto_id_productos')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_detalle_pedido'))
    )
    op.create_index(op.f('ix_detalle_pedido_pedido_id'), 'detalle_pedido', ['pedido_id'], unique=False)

    op.create_table('facturas',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('nombre_cliente', sa.String(length=120), nullable=False),
    sa.Column('cedula_cliente', sa.String(length=30), server_default='', nullable=False),
    sa.Column('total', sa.BigInteger(), nullable=False),
    sa.Column('servicio', sa.BigInteger(), server_default='0', nullable=False),
    sa.Column('descripcion_servicio', sa.Text(), nullable=True),
    sa.Column('recibo_id', sa.Integer(), nullable=True),
    sa.Column('abono_aplicado', sa.BigInteger(), server_default='0', nullable=False),
    sa.Column('fecha', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column('usuario_id', sa.Integer(), nullable=True),
    sa.CheckConstraint('total >= 0 AND servicio >= 0 AND abono_aplicado >= 0', name=op.f('ck_facturas_valores_no_negativos')),
    sa.ForeignKeyConstraint(['recibo_id'], ['recibos.id'], name=op.f('fk_facturas_recibo_id_recibos'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], name=op.f('fk_facturas_usuario_id_usuarios')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_facturas')),
    sa.UniqueConstraint('recibo_id', name=op.f('uq_facturas_recibo_id'))
    )
    op.create_index(op.f('ix_facturas_fecha'), 'facturas', ['fecha'], unique=False)
    op.create_index(op.f('ix_facturas_nombre_cliente'), 'facturas', ['nombre_cliente'], unique=False)

    op.create_table('factura_articulos',
    sa.Column('factura_id', sa.Integer(), nullable=False),
    sa.Column('producto_id', sa.Integer(), nullable=False),
    sa.Column('cantidad', sa.Integer(), nullable=False),
    sa.Column('precio_unitario', sa.BigInteger(), nullable=False),
    sa.Column('nombre', sa.String(length=150), nullable=False),
    sa.Column('costo_unitario', sa.BigInteger(), server_default='0', nullable=False),
    sa.CheckConstraint('cantidad > 0', name=op.f('ck_factura_articulos_cantidad_positiva')),
    sa.ForeignKeyConstraint(['factura_id'], ['facturas.id'], name=op.f('fk_factura_articulos_factura_id_facturas'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['producto_id'], ['productos.id'], name=op.f('fk_factura_articulos_producto_id_productos')),
    sa.PrimaryKeyConstraint('factura_id', 'producto_id', name=op.f('pk_factura_articulos'))
    )
    op.create_index(op.f('ix_factura_articulos_producto_id'), 'factura_articulos', ['producto_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_factura_articulos_producto_id'), table_name='factura_articulos')

    op.drop_table('factura_articulos')
    op.drop_index(op.f('ix_facturas_nombre_cliente'), table_name='facturas')
    op.drop_index(op.f('ix_facturas_fecha'), table_name='facturas')

    op.drop_table('facturas')
    op.drop_index(op.f('ix_detalle_pedido_pedido_id'), table_name='detalle_pedido')

    op.drop_table('detalle_pedido')
    op.drop_index(op.f('ix_recibos_nombre_cliente'), table_name='recibos')
    op.drop_index(op.f('ix_recibos_fecha_registro'), table_name='recibos')
    op.drop_index(op.f('ix_recibos_estado'), table_name='recibos')

    op.drop_table('recibos')
    op.drop_index(op.f('ix_pedidos_fecha'), table_name='pedidos')

    op.drop_table('pedidos')
    op.drop_index(op.f('ix_movimientos_producto_id'), table_name='movimientos')
    op.drop_index(op.f('ix_movimientos_fecha'), table_name='movimientos')

    op.drop_table('movimientos')
    op.drop_table('usuarios')
    op.drop_index('uq_productos_codigo_barras_activo', table_name='productos')
    op.drop_index('uq_productos_nombre_activo', table_name='productos')

    op.drop_table('productos')
    op.drop_table('ajustes_negocio')
