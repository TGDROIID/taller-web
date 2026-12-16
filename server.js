const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);

const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcrypt');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const allowedOrigins = [
    'https://taller-web-bxo6.onrender.com',
    'http://localhost:3000',
    'http://127.0.0.1:3000'
];

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin) || process.env.ALLOW_ALL_ORIGINS === 'true') {
            return callback(null, true);
        }
        return callback(new Error('Origen no permitido por CORS'));
    }
}));

app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
});

app.use(express.static(path.join(__dirname)));

const DEFAULT_URI = "mongodb://Tristan:tgdroiid@ac-cwxmnck-shard-00-00.7ozroal.mongodb.net:27017,ac-cwxmnck-shard-00-01.7ozroal.mongodb.net:27017,ac-cwxmnck-shard-00-02.7ozroal.mongodb.net:27017/?ssl=true&replicaSet=atlas-d5oorh-shard-0&authSource=admin";
const uri = process.env.MONGODB_URI || DEFAULT_URI;
const dbName = process.env.DB_NAME || 'taller_mecanico';

let db;
const PORT = process.env.PORT || 3000;

const ESTADOS_ORDEN_VALIDOS = [
    'recibido',
    'diagnostico',
    'en_reparacion',
    'esperando_refaccion',
    'terminado',
    'entregado',
    'cancelado'
];

function parseObjectId(id) {
    if (!ObjectId.isValid(id)) return null;
    return new ObjectId(id);
}

const mongoOptions = {
    tls: true,
    ...(process.env.MONGO_TLS_INSECURE === 'true' ? { tlsInsecure: true } : {})
};

MongoClient.connect(uri, mongoOptions)
    .then(async client => {
        db = client.db(dbName);
        console.log("¡Conectado exitosamente a MongoDB Atlas!");

        try {
            const countUsuarios = await db.collection('usuarios').countDocuments();
            if (countUsuarios === 0) {
                const hashedPassword = await bcrypt.hash("123", 10);
                await db.collection('usuarios').insertMany([
                    { usuario: "admin", password: hashedPassword, rol: "administrador", nombre: "Carlos (Admin)" },
                    { usuario: "mecanico1", password: hashedPassword, rol: "mecanico", nombre: "Pedro (Mecánico)" },
                    { usuario: "cliente1", password: hashedPassword, rol: "cliente", nombre: "Juan Pérez (Cliente)" }
                ]);
                console.log("Usuarios iniciales creados correctamente.");
            }
        } catch (e) {
            console.log("Aviso en usuarios:", e.message);
        }

        app.listen(PORT, () => {
            console.log(`Servidor corriendo en el puerto ${PORT}`);
        });
    })
    .catch(error => console.error("Error al conectar a MongoDB:", error));

// --- AUTENTICACIÓN ---
app.post('/api/login', async (req, res) => {
    try {
        const { usuario, password } = req.body;
        if (!usuario || !password) {
            return res.status(400).json({ exito: false, mensaje: "Usuario y contraseña requeridos" });
        }

        const user = await db.collection('usuarios').findOne({ usuario: String(usuario).trim() });
        if (!user) return res.status(401).json({ exito: false, mensaje: "Usuario o contraseña incorrectos" });

        const passwordMatch = await bcrypt.compare(String(password), user.password);
        if (!passwordMatch) return res.status(401).json({ exito: false, mensaje: "Usuario o contraseña incorrectos" });

        res.json({
            exito: true,
            rol: user.rol,
            nombre: user.nombre,
            id: user._id,
            usuario: user.usuario
        });
    } catch (error) {
        res.status(500).json({ exito: false, mensaje: "Error en el servidor" });
    }
});

// --- CAMBIAR CONTRASEÑA ---
app.put('/api/usuarios/:id/password', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });

        const { nuevaPassword } = req.body;
        if (!nuevaPassword) return res.status(400).json({ exito: false, mensaje: "La contraseña es requerida" });

        const hashedPassword = await bcrypt.hash(String(nuevaPassword), 10);
        const r = await db.collection('usuarios').updateOne({ _id: oid }, { $set: { password: hashedPassword } });
        if (r.matchedCount === 0) return res.status(404).json({ exito: false, mensaje: "Usuario no encontrado" });

        res.json({ exito: true, mensaje: "¡Contraseña actualizada con éxito!" });
    } catch (error) {
        res.status(500).json({ exito: false, mensaje: "Error al actualizar contraseña" });
    }
});

// --- RUTAS GET (READ) ---
app.get('/api/clientes', async (req, res) => {
    try { res.json(await db.collection('clientes').find().toArray()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});
app.get('/api/vehiculos', async (req, res) => {
    try {
        const filtro = {};
        if (req.query.cliente_id && ObjectId.isValid(req.query.cliente_id)) {
            filtro.cliente_id = new ObjectId(req.query.cliente_id);
        }
        res.json(await db.collection('vehiculos').find(filtro).toArray());
    }
    catch (err) { res.status(500).json({ error: err.message }); }
});
app.get('/api/ordenes', async (req, res) => {
    try {
        const filtro = {};
        if (req.query.mecanico_id && ObjectId.isValid(req.query.mecanico_id)) {
            filtro.mecanico_id = new ObjectId(req.query.mecanico_id);
        }
        if (req.query.cliente_id && ObjectId.isValid(req.query.cliente_id)) {
            filtro.cliente_id = new ObjectId(req.query.cliente_id);
        }
        res.json(await db.collection('ordenes_servicio').find(filtro).toArray());
    }
    catch (err) { res.status(500).json({ error: err.message }); }
});
app.get('/api/empleados', async (req, res) => {
    try { res.json(await db.collection('empleados').find().toArray()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});
app.get('/api/refacciones', async (req, res) => {
    try { res.json(await db.collection('refacciones').find().toArray()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});
app.get('/api/servicios', async (req, res) => {
    try { res.json(await db.collection('servicios').find().toArray()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});
app.get('/api/usuarios', async (req, res) => {
    try { res.json(await db.collection('usuarios').find({}, { projection: { password: 0 } }).toArray()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

// --- RUTAS POST (CREATE) ---
app.post('/api/clientes', async (req, res) => {
    try {
        const nombre = String(req.body.nombre || '').trim();
        const apellidos = String(req.body.apellidos || '').trim();
        const telefonoLimpio = String(req.body.telefono || '').replace(/\D/g, '');
        const correo = String(req.body.correo || '').trim();

        if (nombre.length < 2 || apellidos.length < 2) {
            return res.status(400).json({ exito: false, mensaje: "Nombre y apellidos deben tener al menos 2 caracteres." });
        }
        if (!/^[0-9]{10}$/.test(telefonoLimpio)) {
            return res.status(400).json({ exito: false, mensaje: "El teléfono debe contener exactamente 10 dígitos numéricos." });
        }

        const doc = {
            nombre,
            apellidos,
            telefono: telefonoLimpio,
            correo,
            activo: true,
            fecha_registro: new Date()
        };

        const r = await db.collection('clientes').insertOne(doc);
        res.status(201).json({ exito: true, id: r.insertedId });
    } catch (err) {
        res.status(500).json({ exito: false, mensaje: err.message });
    }
});

app.post('/api/vehiculos', async (req, res) => {
    try {
        const clienteOid = parseObjectId(req.body.cliente_id);
        if (!clienteOid) {
            return res.status(400).json({ exito: false, mensaje: "Debes seleccionar un cliente válido." });
        }

        const placa = String(req.body.placa || req.body.placas || '').trim().toUpperCase();
        const marca = String(req.body.marca || '').trim();
        const modelo = String(req.body.modelo || '').trim();
        const anio = parseInt(req.body.anio ?? req.body.año, 10);

        if (placa.length < 5 || placa.length > 10) {
            return res.status(400).json({ exito: false, mensaje: "La placa debe tener entre 5 y 10 caracteres." });
        }
        if (!marca || !modelo || Number.isNaN(anio)) {
            return res.status(400).json({ exito: false, mensaje: "Marca, modelo y año son obligatorios." });
        }

        const doc = {
            cliente_id: clienteOid,
            placa,
            marca,
            modelo,
            anio,
            ...(req.body.vin ? { vin: String(req.body.vin).trim().toUpperCase() } : {})
        };

        const r = await db.collection('vehiculos').insertOne(doc);
        res.status(201).json({ exito: true, id: r.insertedId });
    } catch (err) {
        res.status(500).json({ exito: false, mensaje: err.message });
    }
});

app.post('/api/ordenes', async (req, res) => {
    try {
        const vehiculoOid = parseObjectId(req.body.vehiculo_id);
        if (!vehiculoOid) {
            return res.status(400).json({ exito: false, mensaje: "Debes seleccionar un vehículo válido." });
        }

        const vehiculoDoc = await db.collection('vehiculos').findOne({ _id: vehiculoOid });
        if (!vehiculoDoc) {
            return res.status(404).json({ exito: false, mensaje: "El vehículo seleccionado no existe." });
        }

        let clienteOid = parseObjectId(req.body.cliente_id) || parseObjectId(vehiculoDoc.cliente_id);
        if (!clienteOid) {
            const primerCliente = await db.collection('clientes').findOne({});
            clienteOid = primerCliente?._id || null;
        }
        if (!clienteOid) {
            return res.status(400).json({ exito: false, mensaje: "No se pudo asociar un cliente válido a la orden." });
        }

        const folio = String(req.body.folio || '').trim();
        if (!folio) {
            return res.status(400).json({ exito: false, mensaje: "El folio es obligatorio." });
        }

        const estadoInicial = ESTADOS_ORDEN_VALIDOS.includes(req.body.estado) ? req.body.estado : "recibido";
        const detalle = String(req.body.observaciones ?? req.body.descripcion ?? '').trim();

        const doc = {
            folio,
            cliente_id: clienteOid,
            vehiculo_id: vehiculoOid,
            estado: estadoInicial,
            fecha_ingreso: new Date(),
            ...(detalle ? { observaciones: detalle, descripcion: detalle } : {})
        };

        if (req.body.mecanico_id && ObjectId.isValid(req.body.mecanico_id)) {
            doc.mecanico_id = new ObjectId(req.body.mecanico_id);
        }

        const r = await db.collection('ordenes_servicio').insertOne(doc);
        res.status(201).json({ exito: true, id: r.insertedId });
    } catch (err) {
        res.status(500).json({ exito: false, mensaje: err.message });
    }
});

app.post('/api/empleados', async (req, res) => {
    try {
        const nombre = String(req.body.nombre || '').trim();
        const puesto = String(req.body.puesto || '').trim();
        const puestosValidos = ['mecanico', 'recepcion', 'gerente', 'refacciones'];

        if (!nombre || !puestosValidos.includes(puesto)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Nombre y puesto válido (mecanico, recepcion, gerente, refacciones) son obligatorios."
            });
        }

        const doc = {
            nombre,
            puesto,
            activo: req.body.activo !== undefined ? Boolean(req.body.activo) : true,
            ...(req.body.telefono ? { telefono: String(req.body.telefono).replace(/\D/g, '') } : {}),
            ...(Array.isArray(req.body.especialidades) ? { especialidades: req.body.especialidades } : {})
        };

        const r = await db.collection('empleados').insertOne(doc);
        res.status(201).json({ exito: true, id: r.insertedId });
    } catch (err) {
        res.status(500).json({ exito: false, mensaje: err.message });
    }
});

app.post('/api/refacciones', async (req, res) => {
    try {
        const nombre = String(req.body.nombre || '').trim();
        const sku = String(req.body.sku || `SKU-${Date.now()}`).trim();
        const precioVenta = parseFloat(req.body.precio_venta ?? req.body.precio);
        const stock = parseInt(req.body.stock, 10);

        if (!nombre || !sku || Number.isNaN(precioVenta) || Number.isNaN(stock)) {
            return res.status(400).json({
                exito: false,
                mensaje: "SKU, nombre, precio de venta y stock son obligatorios."
            });
        }

        const doc = {
            sku,
            nombre,
            precio_venta: precioVenta,
            stock,
            ...(req.body.marca ? { marca: String(req.body.marca).trim() } : {}),
            ...(req.body.precio_costo !== undefined && req.body.precio_costo !== ''
                ? { precio_costo: parseFloat(req.body.precio_costo) }
                : {})
        };

        const r = await db.collection('refacciones').insertOne(doc);
        res.status(201).json({ exito: true, id: r.insertedId });
    } catch (err) {
        res.status(500).json({ exito: false, mensaje: err.message });
    }
});

app.post('/api/servicios', async (req, res) => {
    try {
        const codigo = String(req.body.codigo || `SRV-${Date.now()}`).trim();
        const nombre = String(req.body.nombre || '').trim();
        const precioBase = parseFloat(req.body.precio_base);
        const categoria = String(req.body.categoria || 'mantenimiento').trim();

        if (!codigo || !nombre || Number.isNaN(precioBase) || !categoria) {
            return res.status(400).json({
                exito: false,
                mensaje: "Código, nombre, precio base y categoría son obligatorios."
            });
        }

        const doc = {
            codigo,
            nombre,
            precio_base: precioBase,
            categoria
        };

        const r = await db.collection('servicios').insertOne(doc);
        res.status(201).json({ exito: true, id: r.insertedId });
    } catch (err) {
        res.status(500).json({ exito: false, mensaje: err.message });
    }
});

// --- RUTAS PUT (UPDATE) ---
app.put('/api/clientes/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });

        const payload = { ...req.body };
        if (payload.nombre !== undefined) payload.nombre = String(payload.nombre).trim();
        if (payload.apellidos !== undefined) payload.apellidos = String(payload.apellidos).trim();
        if (payload.correo !== undefined) payload.correo = String(payload.correo).trim();

        if (payload.telefono !== undefined) {
            const telefonoLimpio = String(payload.telefono).replace(/\D/g, '');
            if (!/^[0-9]{10}$/.test(telefonoLimpio)) {
                return res.status(400).json({ exito: false, mensaje: "El teléfono debe contener exactamente 10 dígitos numéricos." });
            }
            payload.telefono = telefonoLimpio;
        }

        const r = await db.collection('clientes').updateOne({ _id: oid }, { $set: payload });
        res.json({ exito: r.matchedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});

app.put('/api/vehiculos/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });

        const payload = { ...req.body };
        if (payload.cliente_id) {
            const cliOid = parseObjectId(payload.cliente_id);
            if (!cliOid) return res.status(400).json({ exito: false, mensaje: "cliente_id inválido" });
            payload.cliente_id = cliOid;
        }
        if (payload.placa !== undefined) payload.placa = String(payload.placa).trim().toUpperCase();
        if (payload.anio !== undefined) payload.anio = parseInt(payload.anio, 10) || 2020;

        const r = await db.collection('vehiculos').updateOne({ _id: oid }, { $set: payload });
        res.json({ exito: r.matchedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});

app.put('/api/empleados/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });

        const payload = { ...req.body };
        if (payload.nombre !== undefined) payload.nombre = String(payload.nombre).trim();
        if (payload.puesto !== undefined) payload.puesto = String(payload.puesto).trim();
        if (payload.telefono !== undefined) payload.telefono = String(payload.telefono).replace(/\D/g, '');

        const r = await db.collection('empleados').updateOne({ _id: oid }, { $set: payload });
        res.json({ exito: r.matchedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});

app.put('/api/ordenes/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });

        const payload = {};
        if (req.body.folio !== undefined) payload.folio = String(req.body.folio).trim();
        if (req.body.observaciones !== undefined) payload.observaciones = String(req.body.observaciones).trim();
        if (req.body.descripcion !== undefined) payload.observaciones = String(req.body.descripcion).trim();

        if (req.body.estado !== undefined) {
            const estadoLimpio = String(req.body.estado).trim();
            if (!ESTADOS_ORDEN_VALIDOS.includes(estadoLimpio)) {
                return res.status(400).json({
                    exito: false,
                    mensaje: `Estado no válido. Usa uno de: ${ESTADOS_ORDEN_VALIDOS.join(', ')}`
                });
            }
            payload.estado = estadoLimpio;
            if (estadoLimpio === 'terminado' || estadoLimpio === 'entregado') {
                payload.fecha_entrega = new Date();
            }
        }

        if (req.body.mecanico_id !== undefined) {
            if (req.body.mecanico_id === '' || req.body.mecanico_id === null) {
                payload.mecanico_id = null;
            } else {
                const mecOid = parseObjectId(req.body.mecanico_id);
                if (!mecOid) return res.status(400).json({ exito: false, mensaje: "mecanico_id inválido" });
                payload.mecanico_id = mecOid;
                if (!payload.estado) {
                    const ordenActual = await db.collection('ordenes_servicio').findOne({ _id: oid });
                    if (ordenActual && ordenActual.estado === 'recibido') {
                        payload.estado = 'en_reparacion';
                    }
                }
            }
        }

        if (req.body.vehiculo_id) {
            const vehOid = parseObjectId(req.body.vehiculo_id);
            if (!vehOid) return res.status(400).json({ exito: false, mensaje: "vehiculo_id inválido" });
            payload.vehiculo_id = vehOid;
        }

        if (req.body.cliente_id) {
            const cliOid = parseObjectId(req.body.cliente_id);
            if (!cliOid) return res.status(400).json({ exito: false, mensaje: "cliente_id inválido" });
            payload.cliente_id = cliOid;
        }

        const r = await db.collection('ordenes_servicio').updateOne({ _id: oid }, { $set: payload });
        res.json({ exito: r.matchedCount > 0 });
    } catch (err) {
        res.status(500).json({ exito: false, mensaje: err.message });
    }
});

app.put('/api/refacciones/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });

        const payload = { ...req.body };
        if (payload.precio_venta !== undefined) payload.precio_venta = parseFloat(payload.precio_venta) || 0;
        if (payload.precio_costo !== undefined && payload.precio_costo !== '') payload.precio_costo = parseFloat(payload.precio_costo) || 0;
        if (payload.stock !== undefined) payload.stock = parseInt(payload.stock, 10) || 0;

        const r = await db.collection('refacciones').updateOne({ _id: oid }, { $set: payload });
        res.json({ exito: r.matchedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});

app.put('/api/servicios/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });

        const payload = { ...req.body };
        if (payload.precio_base !== undefined) payload.precio_base = parseFloat(payload.precio_base) || 0;

        const r = await db.collection('servicios').updateOne({ _id: oid }, { $set: payload });
        res.json({ exito: r.matchedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});

// --- RUTAS DELETE ---
app.delete('/api/clientes/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });
        const r = await db.collection('clientes').deleteOne({ _id: oid });
        res.json({ exito: r.deletedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});

app.delete('/api/vehiculos/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });
        const r = await db.collection('vehiculos').deleteOne({ _id: oid });
        res.json({ exito: r.deletedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});

app.delete('/api/empleados/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });
        const r = await db.collection('empleados').deleteOne({ _id: oid });
        res.json({ exito: r.deletedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});

app.delete('/api/refacciones/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });
        const r = await db.collection('refacciones').deleteOne({ _id: oid });
        res.json({ exito: r.deletedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});

app.delete('/api/ordenes/:id', async (req, res) => {
    try {
        const oid = parseObjectId(req.params.id);
        if (!oid) return res.status(400).json({ exito: false, mensaje: "ID inválido" });
        const r = await db.collection('ordenes_servicio').deleteOne({ _id: oid });
        res.json({ exito: r.deletedCount > 0 });
    } catch (err) { res.status(500).json({ exito: false, mensaje: err.message }); }
});