// Notification service — abstracted behind interface
// Replace stub methods with Termii or Africa's Talking SDK calls.

class NotificationService {
  constructor(provider) {
    this.provider = provider || 'stub';
  }

  async sendSMS(to, message) {
    console.log(`[SMS Stub] To: ${to}, Message: ${message}`);
    // In production:
    // const termii = require('termii-nodejs');
    // await termii.sendMessage({ to, from: 'SharonRoute', sms: message });
    return { success: true, provider: this.provider };
  }

  async sendWhatsApp(to, message) {
    console.log(`[WhatsApp Stub] To: ${to}, Message: ${message}`);
    // In production:
    // const africasTalking = require('africastalking')({ apiKey, username });
    // await africasTalking.send({ to, message, from: 'SharonRoute' });
    return { success: true, provider: this.provider };
  }

  async notifyShipmentStatus(phone, trackingNumber, status) {
    const statusLabels = {
      booked: 'Your shipment has been booked! Tracking number: ' + trackingNumber,
      picked: 'Your package has been picked up. Track: sharonsroute.com/track/' + trackingNumber,
      transit: 'Your shipment is in transit. Track: sharonsroute.com/track/' + trackingNumber,
      delivery: 'Your shipment is out for delivery today!',
      delivered: 'Your shipment has been delivered. Thank you for choosing Sharon Route!',
      failed: 'There was an issue with your delivery. Contact support.'
    };
    const message = statusLabels[status] || `Status update: ${status} for ${trackingNumber}`;
    await this.sendSMS(phone, message);
    await this.sendWhatsApp(phone, message);
  }
}

module.exports = new NotificationService();
