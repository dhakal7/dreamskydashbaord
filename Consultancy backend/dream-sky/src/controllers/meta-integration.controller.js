"use strict";

const metaConfigService = require("../services/meta-config.service");
const metaWebhookService = require("../services/meta-webhook.service");
const whatsappCloudService = require("../services/whatsapp-cloud.service");
const { sendSuccess } = require("../utils/response.util");

const listConfigs = async (req, res, next) => {
    try {
        const configs = await metaConfigService.listIntegrationConfigs(req.user);
        return sendSuccess(res, {
            message: "Meta integration configurations retrieved.",
            data: { configs },
        });
    } catch (err) {
        return next(err);
    }
};

const getConfig = async (req, res, next) => {
    try {
        const config = await metaConfigService.getIntegrationConfig(req.user, req.params.platform);
        return sendSuccess(res, {
            message: "Meta integration configuration retrieved.",
            data: config,
        });
    } catch (err) {
        return next(err);
    }
};

const upsertConfig = async (req, res, next) => {
    try {
        const config = await metaConfigService.upsertIntegrationConfig(
            req.user,
            req.params.platform,
            req.body
        );
        return sendSuccess(res, {
            message: "Meta integration configuration updated.",
            data: config,
        });
    } catch (err) {
        return next(err);
    }
};

const rotateCredentials = async (req, res, next) => {
    try {
        const config = await metaConfigService.rotateIntegrationCredentials(
            req.user,
            req.params.platform,
            req.body
        );
        return sendSuccess(res, {
            message: "Meta integration credentials rotated.",
            data: config,
        });
    } catch (err) {
        return next(err);
    }
};

const checkReadiness = async (req, res, next) => {
    try {
        const readiness = await metaConfigService.checkIntegrationReadiness(req.user);
        return sendSuccess(res, {
            message: "Meta integration readiness evaluated.",
            data: readiness,
        });
    } catch (err) {
        return next(err);
    }
};

const listEvents = async (req, res, next) => {
    try {
        const result = await metaWebhookService.listWebhookEvents(req.user, req.query);
        return sendSuccess(res, {
            message: "Meta webhook events retrieved.",
            data: result,
        });
    } catch (err) {
        return next(err);
    }
};

const getEvent = async (req, res, next) => {
    try {
        const event = await metaWebhookService.getWebhookEventById(req.user, req.params.id);
        return sendSuccess(res, {
            message: "Meta webhook event retrieved.",
            data: event,
        });
    } catch (err) {
        return next(err);
    }
};

const retryEvent = async (req, res, next) => {
    try {
        const event = await metaWebhookService.retryWebhookEvent(
            req.user,
            req.params.id,
            req.body
        );
        return sendSuccess(res, {
            message: "Meta webhook event queued for retry.",
            data: event,
        });
    } catch (err) {
        return next(err);
    }
};

const listStagedDocuments = async (req, res, next) => {
    try {
        const result = await whatsappCloudService.listStagedDocuments(req.user, req.query);
        return sendSuccess(res, {
            message: "Staged WhatsApp documents retrieved.",
            data: result,
        });
    } catch (err) {
        return next(err);
    }
};

const approveStagedDocument = async (req, res, next) => {
    try {
        const result = await whatsappCloudService.approveStagedDocument(
            req.user,
            req.params.id,
            req.body
        );
        return sendSuccess(res, {
            message: "Staged WhatsApp document approved and registered into Document Vault.",
            data: result,
        });
    } catch (err) {
        return next(err);
    }
};

const rejectStagedDocument = async (req, res, next) => {
    try {
        const result = await whatsappCloudService.rejectStagedDocument(
            req.user,
            req.params.id,
            req.body
        );
        return sendSuccess(res, {
            message: "Staged WhatsApp document rejected and removed from staging.",
            data: result,
        });
    } catch (err) {
        return next(err);
    }
};

const getWhatsAppThread = async (req, res, next) => {
    try {
        const thread = await whatsappCloudService.getStudentWhatsAppThread(
            req.user,
            req.params.studentId
        );
        return sendSuccess(res, {
            message: "WhatsApp conversation thread retrieved.",
            data: thread,
        });
    } catch (err) {
        return next(err);
    }
};

const sendWhatsAppReply = async (req, res, next) => {
    try {
        const result = await whatsappCloudService.sendStudentWhatsAppReply(
            req.user,
            req.params.studentId,
            req.body
        );
        return sendSuccess(res, {
            message: "WhatsApp message sent.",
            data: result,
        });
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    listConfigs,
    getConfig,
    upsertConfig,
    rotateCredentials,
    checkReadiness,
    listEvents,
    getEvent,
    retryEvent,
    listStagedDocuments,
    approveStagedDocument,
    rejectStagedDocument,
    getWhatsAppThread,
    sendWhatsAppReply,
};
